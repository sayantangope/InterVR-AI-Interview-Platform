import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildResumePrompt } from "@/lib/ai/prompts/resume";
import { getLLMProvider } from "@/lib/ai/providers";
import { parsedResumeSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getStorage, isResumeKeyOwnedBy } from "@/lib/storage";
import { getResume, setResumeParsed, setResumeStatus } from "@/modules/profile-resume/repo";

const bodySchema = z.strictObject({ resumeId: z.string() });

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

        // 3. Extract structured data with the PDF as a file part. The provider
        //    validates the reply against the schema. Never log the result: it
        //    contains the candidate's resume.
        const { object: parsed } = await getLLMProvider().generateObject({
            schema: parsedResumeSchema,
            ...buildResumePrompt(),
            files: [{ data: pdf, mediaType: "application/pdf" }],
            timeoutMs: 45_000, // reading a whole PDF takes longer than the 20 s default
        });

        // 4. Store the structured data on the resume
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
