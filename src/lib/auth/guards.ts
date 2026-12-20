import "server-only";
import { connectDb } from "@/lib/db";
import { identifyUser } from "@/lib/monitoring";
import { InterviewSession } from "@/models";
import { makeGuards } from "./guards.core";
import { getSessionUserId } from "./session";

export const { requireUser, requireSessionOwner } = makeGuards({
  auth: async () => {
    const userId = await getSessionUserId();
    if (userId) identifyUser(userId);
    return { userId };
  },
  connect: connectDb,
  findSessionById: (id) => InterviewSession.findById(id).lean(),
});
