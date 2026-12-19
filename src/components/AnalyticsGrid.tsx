"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  History,
  Brain,
  Eye,
  Flame,
  FileText,
  MapPin,
  Briefcase,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api-client";
import { normalizeStatus } from "@/lib/interview/status";

interface ProfileView {
  avatar_url?: string;
  full_name?: string;
  state?: string;
  tech_stack?: string;
  has_resume?: boolean;
}
interface ReportView {
  overall_score?: number;
  breakdown?: { behavioral?: { gaze_score?: number } };
}
interface SessionView {
  status?: string;
  reports?: (ReportView | null)[];
}

export default function AnalyticsGrid() {
  const router = useRouter();
  const [, setLoading] = useState(true);
  const [userData, setUserData] = useState<ProfileView | null>(null);
  const [stats, setStats] = useState({
    confidenceScore: 0,
    gazeScore: 0,
    streak: 0,
    totalMocks: 0,
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [profileRes, sessionsRes] = await Promise.allSettled([
          api<{ profile: any }>("/me/profile"),
          api<{ sessions: SessionView[] }>("/sessions"),
        ]);
        const signedOut = [profileRes, sessionsRes].some(
          (r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.status === 401,
        );
        if (signedOut) {
          router.push("/login");
          return;
        }
        if (sessionsRes.status === "rejected") throw new Error("Failed to load sessions");

        if (profileRes.status === "fulfilled") setUserData(profileRes.value.profile);
        const sessData: SessionView[] = sessionsRes.value.sessions;

        // Calculate Stats
        const completedMocks =
          sessData?.filter((s) => normalizeStatus(s.status) === "completed").length || 0;
        const reports =
          sessData?.flatMap((s) => s.reports || []).filter((r): r is ReportView => !!r) || [];

        const avgScore =
          reports.length > 0
            ? Math.round(
                reports.reduce(
                  (acc, curr) => acc + (curr.overall_score || 0),
                  0,
                ) / reports.length,
              )
            : 0;

        // Extract gaze/confidence from breakdown if available, else use avgScore as proxy
        let totalGaze = 0;
        let reportsWithGaze = 0;
        reports.forEach((r) => {
          const breakdown = r.breakdown;
          if (breakdown?.behavioral?.gaze_score) {
            totalGaze += breakdown.behavioral.gaze_score;
            reportsWithGaze++;
          }
        });

        setStats({
          confidenceScore: avgScore,
          gazeScore:
            reportsWithGaze > 0
              ? Math.round(totalGaze / reportsWithGaze)
              : avgScore > 0
                ? avgScore + 5
                : 0,
          streak: 0, // logic for streak can be added later
          totalMocks: completedMocks,
        });
      } catch (error) {
        console.error("Error fetching dashboard data:", error);
        toast.error("Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [router]);

  const getInitials = (name: string) =>
    name
      ?.split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "U";

  return (
    <div className="space-y-4">
      {/* 1. User Identity Card */}
      <Card className="bg-card border-border shadow-xl backdrop-blur-xl rounded-[2rem] overflow-hidden border-b-4 border-b-primary">
        <CardContent className="pt-8 pb-6 flex flex-col items-center">
          <Avatar className="h-24 w-24 border-4 border-background shadow-2xl mb-4">
            <AvatarImage src={userData?.avatar_url} />
            <AvatarFallback className="bg-linear-to-br from-primary to-primary/80 text-primary-foreground text-2xl font-black">
              {getInitials(userData?.full_name ?? "")}
            </AvatarFallback>
          </Avatar>
          <h2 className="text-xl font-black text-foreground">
            {userData?.full_name || "User Name"}
          </h2>
          <div className="flex items-center gap-2 mt-1 text-muted-foreground text-sm font-medium">
            <MapPin className="w-3.5 h-3.5 text-primary" />
            {userData?.state || "Location not set"}
          </div>
          <div className="mt-4 flex items-center gap-2 px-4 py-1.5 bg-primary/20 text-primary rounded-full text-xs font-bold uppercase tracking-wider">
            <Briefcase className="w-3 h-3" />
            {userData?.tech_stack || "Not Specified"}
          </div>
        </CardContent>
      </Card>

      {/* 2. All Performance Cards in a Stack */}
      <div className="grid grid-cols-1 gap-4">
        {/* Score Card */}
        <Card className="bg-card border-border shadow-md backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase flex items-center justify-between">
              Avg. Score <Brain className="w-4 h-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {stats.confidenceScore}%
            </div>
            <Progress
              value={stats.confidenceScore}
              className="mt-2 h-1.5 bg-muted [&>div]:bg-primary"
            />
          </CardContent>
        </Card>

        {/* Gaze Card */}
        <Card className="bg-card border-border shadow-md backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase flex items-center justify-between">
              Gaze / Focus <Eye className="w-4 h-4 text-amber-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {stats.gazeScore}%
            </div>
            <Progress
              value={stats.gazeScore}
              className="mt-2 h-1.5 bg-muted [&>div]:bg-amber-500"
            />
          </CardContent>
        </Card>

        {/* Streak Card */}
        <Card className="bg-card border-border shadow-md backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase flex items-center justify-between">
              Streak <Flame className="w-4 h-4 text-orange-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              🔥 {stats.streak} Days
            </div>
          </CardContent>
        </Card>

        {/* Resume Card */}
        <Card className="bg-card border-border shadow-md backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase flex items-center justify-between">
              Resume <FileText className="w-4 h-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-lg font-black ${userData?.has_resume ? "text-emerald-500" : "text-red-500"}`}
            >
              {userData?.has_resume ? "Parsed & Active" : "Missing"}
            </div>
          </CardContent>
        </Card>

        {/* Mocks Card */}
        <Card className="bg-card border-border shadow-md backdrop-blur-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase flex items-center justify-between">
              Completed <History className="w-4 h-4 text-muted-foreground" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {stats.totalMocks} Sessions
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
