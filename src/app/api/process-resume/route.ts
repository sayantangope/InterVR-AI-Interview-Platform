import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { GEMINI_MODEL } from "@/lib/ai-model";
import { connectDb } from "@/lib/db";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getStorage, isResumeKeyOwnedBy } from "@/lib/storage";
import { getResume, setResumeParsed, setResumeStatus } from "@/modules/profile-resume/repo";

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_GEMINI_API_KEY!);

const bodySchema = z.strictObject({ resumeId: z.string() });

// Model output is untrusted: validate its shape before it reaches the database.
const text = z.string().nullish().transform((v) => v ?? undefined);
const textList = z.array(z.string()).catch([]);
const parsedResumeSchema = z.object({
  skills: textList,
  experience: z
    .array(z.object({ role: text, company: text, duration: text, highlights: textList }))
    .catch([]),
  projects: z
    .array(z.object({ name: text, tech_stack: textList, description: text }))
    .catch([])
    .transform((list) =>
      list.map(({ tech_stack, ...rest }) => ({ ...rest, techStack: tech_stack })),
    ),
  education: z
    .object({ degree: text, institution: text, year: text, gpa: text })
    .nullish()
    .catch(undefined)
    .transform((v) => v ?? undefined),
  certifications: textList,
  summary: text,
});

const EXTRACTION_PROMPT = `You are a resume parsing expert. Analyze the provided PDF resume and extract structured information.

Return ONLY a valid JSON object with this exact structure (no markdown, no code fences, just raw JSON):
{
  "skills": ["skill1", "skill2"],
  "experience": [
    {
      "role": "Job Title",
      "company": "Company Name",
      "duration": "e.g. Jun 2023 - Present",
      "highlights": ["achievement1", "achievement2"]
    }
  ],
  "projects": [
    {
      "name": "Project Name",
      "tech_stack": ["React", "Node.js"],
      "description": "Brief description of what the project does"
    }
  ],
  "education": {
    "degree": "B.Tech in Computer Science",
    "institution": "University Name",
    "year": "2024",
    "gpa": "8.5/10"
  },
  "certifications": ["Cert 1", "Cert 2"],
  "summary": "A 2-3 sentence professional summary of the candidate based on their resume"
}

If a section has no data, use an empty array [] or null. Always return valid JSON.`;

export async function POST(request: NextRequest) {
    let owner: { userId: string; resumeId: string } | undefined;
    try {
        const { userId } = await requireUser();
        const { resumeId } = bodySchema.parse(await request.json().catch(() => null));
        await connectDb();

        // 1. Load the resume by id; only the owner can see it, and its storage
        //    key must live under resumes/<userId>/ (never a client-supplied path).
        const resume = await getResume(userId, resumeId);
        if (!resume || !isResumeKeyOwnedBy(resume.storageKey, userId)) {
            return NextResponse.json({ error: "Resume not found.", code: "not_found" }, { status: 404 });
        }
        owner = { userId, resumeId };

        // 2. Read the PDF through the storage layer. The upload goes straight to
        //    the store, so check here that it finished and really is a PDF.
        const pdf = await getStorage().get(resume.storageKey).catch(() => null);
        if (!pdf) {
            owner = undefined; // nothing to mark failed: the upload never completed
            return NextResponse.json(
                { error: "Your resume upload did not finish. Please upload it again.", code: "not_uploaded" },
                { status: 409 },
            );
        }
        if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
            await setResumeStatus(userId, resumeId, "failed");
            owner = undefined;
            return NextResponse.json(
                { error: "That file is not a PDF. Please upload your resume as a PDF.", code: "unsupported_type" },
                { status: 415 },
            );
        }
        await setResumeStatus(userId, resumeId, "processing");
        const pdfBase64 = pdf.toString("base64");

        // 3. Send to Gemini for extraction
        const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });

        const result = await model.generateContent([
            { text: EXTRACTION_PROMPT },
            {
                inlineData: {
                    mimeType: "application/pdf",
                    data: pdfBase64,
                },
            },
        ]);

        // 4. Parse the JSON response (strip any markdown fences if present).
        //    Never log the model output: it contains the candidate's resume.
        const cleanJson = result.response
            .text()
            .replace(/```json\n?/g, "")
            .replace(/```\n?/g, "")
            .trim();
        const parsed = parsedResumeSchema.parse(JSON.parse(cleanJson));

        // 5. Store the structured data on the resume
        await setResumeParsed(userId, resumeId, parsed);

        return NextResponse.json({
            success: true,
            message: "Resume processed successfully",
        });
    } catch (error) {
        if (owner) {
            await setResumeStatus(owner.userId, owner.resumeId, "failed").catch(() => {});
        }
        return toErrorResponse(error);
    }
}
