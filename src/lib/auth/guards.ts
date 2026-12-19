import "server-only";
import { auth } from "@clerk/nextjs/server";
import { connectDb } from "@/lib/db";
import { identifyUser } from "@/lib/monitoring";
import { InterviewSession } from "@/models";
import { makeGuards } from "./guards.core";

export const { requireUser, requireSessionOwner } = makeGuards({
  auth: async () => {
    const { userId } = await auth();
    if (userId) identifyUser(userId);
    return { userId };
  },
  connect: connectDb,
  findSessionById: (id) => InterviewSession.findById(id).lean(),
});
