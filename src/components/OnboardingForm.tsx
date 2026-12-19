"use client";

import { useState, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  UploadCloud,
  CheckCircle2,
  Loader2,
  GraduationCap,
  User as UserIcon,
  FileText,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { track } from "@/lib/analytics";
import { saveProfile, startResumeParsing, uploadResume } from "@/lib/profile-client";

const onboardingSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  country: z.string().min(2, "Country is required"),
  state: z.string().min(2, "State/Region is required"),
  institutionName: z.string().min(2, "Institution name is required"),
  yearOfStudy: z.string().min(1, "Please select an option"),
  cgpa: z.number().min(0).max(10, "CGPA cannot exceed 10").optional(),
  techStack: z.string().min(1, "Please select a target role"),
  acceptTerms: z.boolean().refine((v) => v, "Please accept the Terms and Privacy Policy to continue"),
});

type OnboardingValues = z.infer<typeof onboardingSchema>;

const STUDY_YEARS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "5th Year",
  "Graduated",
  "Post-Graduate",
];

const ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "MERN Stack Developer",
  "Next.js Developer",
  "Java Backend Engineer",
  "Data Scientist",
  "Product Manager",
];

export function OnboardingForm() {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<OnboardingValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      fullName: "",
      country: "",
      state: "",
      institutionName: "",
      yearOfStudy: "",
      cgpa: undefined,
      techStack: "",
      acceptTerms: false,
    },
  });

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type !== "application/pdf") {
        toast.error("Please upload a PDF file");
        return;
      }
      setFile(droppedFile);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (selectedFile.type !== "application/pdf") {
        toast.error("Please upload a PDF file");
        return;
      }
      setFile(selectedFile);
    }
  };

  const onSubmit = async ({ acceptTerms, ...data }: OnboardingValues) => {
    if (!acceptTerms) return; // the form schema already blocks this
    if (!file) {
      toast.error("Please upload your resume");
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Upload the resume (the server validates it and chooses the key)
      const resumeId = await uploadResume(file);

      // 2. Record the Terms / Privacy acceptance (the server stores the version and time),
      //    then save the onboarding details; finishing onboarding needs that record.
      await api("/me/consents", { method: "POST", json: { kind: "terms" }, fallback: "Could not save your acceptance." });
      await saveProfile(data);
      track("signup_completed");

      // 3. Fire-and-forget: parse the resume with Gemini in the background
      startResumeParsing(resumeId);

      toast.success("Profile setup complete! Welcome to InterVR.");
      router.push("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "An error occurred during onboarding.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto bg-white/70 border border-slate-200 rounded-3xl p-8 md:p-10 shadow-xl relative overflow-hidden">
      <div className="absolute top-0 right-0 w-64 h-64 bg-orange-500/10 rounded-full blur-[80px] -mr-32 -mt-32 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-amber-500/10 rounded-full blur-[80px] -ml-24 -mb-24 pointer-events-none" />

      <div className="mb-10 text-center relative z-10">
        <h2 className="text-3xl font-extrabold text-slate-900 mb-2 tracking-tight">
          Complete Your Profile
        </h2>
        <p className="text-slate-600">
          Tell us a bit about yourself so the AI can personalize your interview
          experience.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-10 relative z-10"
      >
        {/* Step 1: Basic Personal Info */}
        <div className="space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
            <UserIcon className="w-5 h-5 text-orange-500" />
            <h3 className="text-lg font-semibold text-slate-800">
              Personal Details
            </h3>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Full Name
              </label>
              <input
                {...register("fullName")}
                className={`w-full bg-white border ${errors.fullName ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all`}
                placeholder="John Doe"
              />
              {errors.fullName && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.fullName.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Country
              </label>
              <input
                {...register("country")}
                className={`w-full bg-white border ${errors.country ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all`}
                placeholder="India"
              />
              {errors.country && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.country.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                State / Region
              </label>
              <input
                {...register("state")}
                className={`w-full bg-white border ${errors.state ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all`}
                placeholder="Maharashtra"
              />
              {errors.state && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.state.message}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Step 2: Academy Info */}
        <div className="space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
            <GraduationCap className="w-5 h-5 text-orange-500" />
            <h3 className="text-lg font-semibold text-slate-800">
              Academic Background
            </h3>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Institution / University Name
              </label>
              <input
                {...register("institutionName")}
                className={`w-full bg-white border ${errors.institutionName ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all`}
                placeholder="Harvard University..."
              />
              {errors.institutionName && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.institutionName.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Year of Study
              </label>
              <select
                {...register("yearOfStudy")}
                className={`w-full bg-white border ${errors.yearOfStudy ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all appearance-none`}
              >
                <option value="" disabled>
                  Select year
                </option>
                {STUDY_YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
              {errors.yearOfStudy && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.yearOfStudy.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Current CGPA
              </label>
              <input
                type="number"
                step="0.01"
                {...register("cgpa", { valueAsNumber: true })}
                className={`w-full bg-white border ${errors.cgpa ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all`}
                placeholder="e.g. 8.5"
              />
              {errors.cgpa && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.cgpa.message}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Step 3: Interview Target & Upload */}
        <div className="space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
            <FileText className="w-5 h-5 text-orange-500" />
            <h3 className="text-lg font-semibold text-slate-800">
              Interview Context
            </h3>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Target Role
            </label>
            <select
              {...register("techStack")}
              className={`w-full bg-white border ${errors.techStack ? "border-red-500" : "border-slate-300"} rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-all appearance-none`}
            >
              <option value="" disabled>
                Select a role
              </option>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            {errors.techStack && (
              <p className="text-red-500 text-sm mt-1">
                {errors.techStack.message}
              </p>
            )}
          </div>

          <div className="pt-2">
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Resume Upload (PDF)
            </label>
            <div
              className={`border-2 border-dashed rounded-3xl p-10 text-center transition-all ${
                isDragging
                  ? "border-orange-500 bg-orange-50"
                  : file
                    ? "border-emerald-500 bg-emerald-50"
                    : "border-slate-300 bg-slate-50 hover:border-orange-400 hover:bg-orange-50/50"
              }`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !file && fileInputRef.current?.click()}
            >
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept=".pdf,application/pdf"
                onChange={handleFileSelect}
              />

              {file ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 mb-2 shadow-sm">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div className="text-slate-900 font-medium">{file.name}</div>
                  <div className="text-sm text-slate-500 mb-4">
                    {(file.size / 1024 / 1024).toFixed(2)} MB
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-700 rounded-lg text-sm transition-colors"
                  >
                    Remove File
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4 cursor-pointer">
                  <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:text-orange-500 group-hover:bg-orange-100 transition-colors">
                    <UploadCloud className="w-8 h-8" />
                  </div>
                  <div>
                    <div className="text-slate-900 font-medium mb-1">
                      Click to upload or drag and drop
                    </div>
                    <div className="text-sm text-slate-500">
                      PDFs only (Max 5MB)
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Terms */}
        <div className="space-y-2">
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              {...register("acceptTerms")}
              aria-describedby={errors.acceptTerms ? "accept-terms-error" : undefined}
              className="mt-1 h-4 w-4 rounded border-slate-300 accent-orange-500"
            />
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-600 underline">
                Terms of Service
              </Link>{" "}
              and the{" "}
              <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-600 underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {errors.acceptTerms && (
            <p id="accept-terms-error" role="alert" className="text-sm text-red-500">
              {errors.acceptTerms.message}
            </p>
          )}
        </div>

        {/* Submit */}
        <div className="pt-6">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 py-4 px-6 bg-linear-to-r from-orange-400 to-orange-500 hover:from-orange-500 hover:to-orange-600 text-white font-bold rounded-2xl transition-all shadow-lg hover:shadow-orange-500/30 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 focus:ring-offset-white disabled:opacity-70 disabled:cursor-not-allowed text-lg"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-6 h-6 animate-spin" />
                Saving Profile...
              </>
            ) : (
              "Save & Continue to Dashboard"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
