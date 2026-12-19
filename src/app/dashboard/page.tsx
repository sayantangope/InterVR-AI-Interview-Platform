"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { preloadInterviewer } from "@/lib/interviewer/preload";
import InterviewerChoice from "@/components/interviewer/InterviewerChoice";
import { DEFAULT_INTERVIEWER, normalizeInterviewer, type InterviewerId } from "@/lib/interviewer/profiles";
import { canResume, normalizeStatus, STATUS_BADGE, STATUS_TONE_CLASS } from "@/lib/interview/status";
import {
  History,
  Mic,
  Video,
  Camera,
  Wifi,
  Brain,
  Eye,
  Flame,
  PlayCircle,
  User as UserIcon,
  FileText,
  ChevronDown,
  X,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { api, ApiError } from "@/lib/api-client";
import { isOutOfQuota, quotaText, type Quota } from "@/lib/interview/quota-text";
import { JD_MAX_CHARS } from "@/lib/interview/jd";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function StreakCalendar({ recentInterviews }: { recentInterviews: any[] }) {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  // Build a set of active days from interviews this month
  const activeDays = useMemo(() => {
    const set = new Set<number>();
    recentInterviews.forEach((iv) => {
      const d = new Date(iv.date);
      if (d.getMonth() === month && d.getFullYear() === year) {
        set.add(d.getDate());
      }
    });
    return set;
  }, [recentInterviews, month, year]);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="flex-1 flex flex-col">
      <div className="text-xs font-semibold text-slate-500 mb-3">
        {MONTH_NAMES[month]} {year}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAY_LABELS.map((l) => (
          <div key={l} className="text-[10px] font-medium text-muted-foreground pb-1">
            {l}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`empty-${i}`} />;
          const isToday = day === today.getDate();
          const isActive = activeDays.has(day);
          return (
            <div
              key={day}
              className={`relative aspect-square flex items-center justify-center rounded-md text-[11px] font-medium transition-colors
                ${isToday ? "ring-1 ring-primary text-primary font-bold" : ""}
                ${isActive ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-muted"}
              `}
            >
              {day}
              {isActive && (
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-primary" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [selectedTopics, setSelectedTopics] = useState<string[]>([
    "Next.js & React",
  ]);
  const [isTopicDropdownOpen, setIsTopicDropdownOpen] = useState(false);

  // Constant list of topics
  const availableTopics = [
    "Next.js & React",
    "Flutter & Dart",
    "PostgreSQL",
    "Docker & K8s",
    "System Design",
    "Behavioral",
    "Python & Django",
    "Go & Microservices",
    "Java & Spring Boot",
  ];
  const [difficulty, setDifficulty] = useState("Medium (Junior/Mid)");
  const [duration, setDuration] = useState("Short (15m)");
  const [tone, setTone] = useState("Strict");
  const [interviewer, setInterviewer] = useState<InterviewerId>(DEFAULT_INTERVIEWER);
  const [isStarting, setIsStarting] = useState(false);
  const [jdText, setJdText] = useState("");

  const [quota, setQuota] = useState<Quota | null>(null);
  const outOfQuota = isOutOfQuota(quota);
  const refreshQuota = async () => {
    // Optional information: if it cannot be loaded the dashboard simply shows nothing.
    const result = await api<{ quota: Quota }>("/me/usage").catch(() => null);
    if (result) setQuota(result.quota);
  };

  const [userData, setUserData] = useState<any>(null);
  const [recentInterviews, setRecentInterviews] = useState<any[]>([]);
  const [stats, setStats] = useState({
    confidenceScore: 0,
    gazeScore: 0,
    streak: 0,
    totalMocks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [showCamera, setShowCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const router = useRouter();

  useEffect(() => {
    try { setInterviewer(normalizeInterviewer(localStorage.getItem("inter-vr:interviewer"))); }
    catch { /* Device storage may be disabled. The default remains available. */ }
  }, []);
  useEffect(() => { void preloadInterviewer(interviewer); }, [interviewer]);

  const chooseInterviewer = (choice: InterviewerId) => {
    setInterviewer(choice);
    try { localStorage.setItem("inter-vr:interviewer", choice); } catch { /* Optional preference storage. */ }
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [profileRes, sessionsRes, quotaRes] = await Promise.allSettled([
          api<{ profile: any }>("/me/profile"),
          api<{ sessions: any[] }>("/sessions"),
          api<{ quota: Quota }>("/me/usage"),
        ]);
        const signedOut = [profileRes, sessionsRes].some(
          (r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.status === 401,
        );
        if (signedOut) {
          router.push("/login");
          return;
        }
        if (sessionsRes.status === "rejected") throw new Error("Failed to load sessions");

        // Profile and recent sessions (each with its report score, if any)
        if (profileRes.status === "fulfilled") setUserData(profileRes.value.profile);
        if (quotaRes.status === "fulfilled") setQuota(quotaRes.value.quota);
        const sessData: any[] = sessionsRes.value.sessions;

        // Map sessions to UI format
        const mappedInterviews = (sessData || []).map((sess: any) => {
          const report = sess.reports?.[0];
          return {
            id: sess.id,
            reportId: report?.id || null,
            date: new Date(sess.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            }),
            type: sess.topic,
            persona: sess.tone,
            score: report ? `${report.overall_score}%` : "Pending",
            rawScore: report?.overall_score || 0,
            status: normalizeStatus(sess.status),
          };
        });
        setRecentInterviews(mappedInterviews);

        // Calculate Stats
        const completedMocks =
          sessData?.filter((s) => normalizeStatus(s.status) === "completed").length || 0;
        const reports =
          sessData?.flatMap((s) => s.reports || []).filter((r) => r) || [];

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
          const breakdown = r.breakdown as any;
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
      } catch (error: any) {
        console.error("Error fetching dashboard data:", error);
        toast.error("Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [router]);

  const buttonRef = useRef<HTMLButtonElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Set variables to track mouse position for the background glow
    buttonRef.current.style.setProperty("--mouse-x", `${x}px`);
    buttonRef.current.style.setProperty("--mouse-y", `${y}px`);
  };

  const startSimulation = async () => {
    setIsStarting(true);
    void preloadInterviewer(interviewer);
    try {
      const created = await api<{ sessionId: string }>("/sessions", {
        method: "POST",
        json: {
          topics: selectedTopics,
          difficulty,
          duration,
          tone,
          interviewer,
          jdText: jdText.trim() || undefined,
        },
        fallback: "Failed to create session",
      });
      const session = { id: created.sessionId };

      toast.loading("Generating interview questions...", {
        id: "gen-questions",
      });

      await api(`/sessions/${session.id}/questions`, {
        method: "POST",
        fallback: "Failed to generate questions",
      });

      toast.success("Interview ready! Entering room...", {
        id: "gen-questions",
      });
      router.push(`/interview/${session.id}`);
    } catch (error: any) {
      toast.dismiss("gen-questions");
      toast.error(error.message || "Something went wrong.");
    } finally {
      setIsStarting(false);
      void refreshQuota(); // the interview just started (or was refused) changes what is left
    }
  };

  const [micStatus, setMicStatus] = useState<"testing" | "ready" | "error">(
    "testing",
  );
  const [camStatus, setCamStatus] = useState<"testing" | "ready" | "error">(
    "testing",
  );
  const [latency, setLatency] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;

    const checkHardware = async () => {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        if (mounted) setMicStatus("ready");
        audioStream.getTracks().forEach((track) => track.stop());
      } catch {
        if (mounted) setMicStatus("error");
      }

      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: true,
        });
        if (mounted) setCamStatus("ready");
        videoStream.getTracks().forEach((track) => track.stop());
      } catch {
        if (mounted) setCamStatus("error");
      }

      const pingStart = performance.now();
      try {
        await fetch("/api/health", { method: "HEAD", cache: "no-store" });
        const rtt = Math.round(performance.now() - pingStart);
        if (mounted) setLatency(rtt);
      } catch {
        if (mounted) setLatency(null);
      }
    };

    checkHardware();
    return () => {
      mounted = false;
    };
  }, []);

  // Camera stream toggle
  useEffect(() => {
    let stream: MediaStream | null = null;
    if (showCamera && videoRef.current) {
      navigator.mediaDevices
        .getUserMedia({ video: true })
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
          }
        })
        .catch(() => setShowCamera(false));
    }
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [showCamera]);

  const userFirstName = userData?.full_name?.split(" ")[0] || "Guest";
  const userRole = userData?.tech_stack || "Candidate";
  const userInitial = userData?.full_name?.charAt(0) || "G";
  const hasResume = !!userData?.processed_resume;
  const [isRetryingParse, setIsRetryingParse] = useState(false);
  const retryResumeParsing = async () => {
    if (!userData?.resume_id) return;
    setIsRetryingParse(true);
    try {
      await api(`/resumes/${userData.resume_id}/parse`, { method: "POST" });
      const profile = await api<{ profile: any }>("/me/profile").catch(() => null);
      if (profile) setUserData(profile.profile);
      toast.success("Resume parsed.");
    } catch {
      toast.error("Could not parse your resume. Please try again.");
    } finally {
      setIsRetryingParse(false);
    }
  };
  const userAvatar = userData?.avatar_url;

  return (
    <div className="relative min-h-screen bg-background text-foreground font-sans selection:bg-primary/30 overflow-x-hidden">
      {/* Background glow effects */}
      {/* <div className="absolute h-full w-full bg-gradient-to-r from-primary/20 to-primary/30"></div> */}
      {/* Dashboard Content */}
      <div className="relative p-4 md:p-8 space-y-8 max-w-7xl mx-auto w-full z-10">
        <div className="mb-2 md:mb-4">
          <h1 className="text-3xl md:text-5xl font-extrabold text-foreground drop-shadow-sm tracking-tight">
            Welcome back, {userFirstName}
          </h1>
        </div>

        {/* Top Section: 2 Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
          {/* Left: User Profile / Camera Card */}
          <Card
            className="bg-card/80 border-border shadow-xl backdrop-blur-xl rounded-[2rem] relative overflow-hidden cursor-pointer group"
            onClick={() => setShowCamera((prev) => !prev)}
          >
            {/* <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-secondary to-transparent opacity-50" /> */}
            <CardContent className="p-10 flex flex-col items-center h-full">
              <div className="relative">
                <div className="relative w-[200px] aspect-square rounded-full overflow-hidden">
                  {showCamera ? (
                    <div>
                      <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="w-full aspect-square rounded-full object-cover scale-x-[-1]"
                      />
                    </div>
                  ) : userAvatar ? (
                    <img
                      src={userAvatar}
                      alt={userFirstName}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="rounded-full aspect-square bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center">
                      <span className="text-7xl font-black text-primary-foreground">
                        {userInitial}
                      </span>
                    </div>
                  )}

                  {/* Overlay hint */}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <div className="flex items-center gap-2 text-white text-sm font-medium bg-black/60 px-4 py-2 rounded-full backdrop-blur-sm">
                      <Camera className="w-4 h-4" />
                      {showCamera ? "Show Profile" : "Show Camera"}
                    </div>
                  </div>
                </div>
                <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-red-500/90 px-2.5 py-1 rounded-full text-[10px] font-bold text-white uppercase tracking-wider">
                  <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  Live
                </div>
              </div>
              <div className="p-4 text-center w-full">
                <p className="font-bold text-lg text-foreground">
                  {userData?.full_name || "Guest"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">{userRole}</p>
              </div>
            </CardContent>
          </Card>

          {/* Right: Primary Action Card */}
          <Card className="relative overflow-hidden border-border bg-card/80 backdrop-blur-xl shadow-2xl rounded-[2rem]">
            <CardHeader className="text-center md:text-left">
              <CardTitle className="text-2xl md:text-3xl font-extrabold tracking-tight text-card-foreground">
                Enter the VR Interview Room
              </CardTitle>
              <CardDescription className="text-base text-muted-foreground">
                Configure your simulation parameters. The AI will adapt
                dynamically to your answers.
              </CardDescription>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-4">
                <Badge
                  variant="default"
                  className="flex items-center gap-1.5 px-3 py-1 bg-foreground hover:bg-foreground/90 text-background"
                >
                  <UserIcon className="w-3 h-3" /> Interview Profile Ready
                </Badge>
                <Badge
                  variant="secondary"
                  className="flex items-center gap-1.5 px-3 py-1 bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium"
                >
                  <Brain className="w-3 h-3 text-primary" /> Tech: {userRole}
                </Badge>
                <Badge
                  variant="outline"
                  className={`flex items-center gap-1.5 px-3 py-1 font-medium ${hasResume ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" : "bg-destructive/10 text-destructive border-destructive/20"}`}
                >
                  <FileText className="w-3 h-3" /> Resume:{" "}
                  {hasResume ? "Attached" : userData?.has_resume ? "Not parsed" : "Missing"}
                </Badge>
                {!hasResume && userData?.has_resume && (
                  <button
                    type="button"
                    onClick={retryResumeParsing}
                    disabled={isRetryingParse}
                    className="text-xs font-bold px-3 py-1 rounded-full border border-primary/40 text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
                  >
                    {isRetryingParse ? "Parsing…" : "Retry parsing"}
                  </button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-2 relative md:col-span-2 lg:col-span-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Topics
                  </label>

                  {/* Custom Multi-Select Input Box with Shadcn DropdownMenu */}
                  <DropdownMenu
                    open={isTopicDropdownOpen}
                    onOpenChange={setIsTopicDropdownOpen}
                  >
                    <DropdownMenuTrigger asChild>
                      <div className="w-full min-h-[42px] bg-background border border-input shadow-sm rounded-lg px-2 py-2 text-sm focus-within:border-ring focus-within:ring-1 focus-within:ring-ring transition-all cursor-pointer flex flex-wrap gap-2 items-center relative">
                        <div className="flex flex-wrap gap-2 flex-grow">
                          {selectedTopics.length === 0 && (
                            <span className="text-muted-foreground py-0.5 pointer-events-none">
                              Select technologies or topics...
                            </span>
                          )}
                          {selectedTopics.map((t) => (
                            <div
                              key={t}
                              className="flex items-center gap-1 bg-primary/20 text-primary font-medium px-2.5 py-1 rounded-md text-xs border border-primary/30 group"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span>{t}</span>
                              <button
                                className="hover:text-primary/80 transition-colors focus:outline-none"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTopics((prev) =>
                                    prev.filter((item) => item !== t),
                                  );
                                }}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                        <div className="text-muted-foreground p-1">
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isTopicDropdownOpen ? "rotate-180" : ""}`}
                          />
                        </div>
                      </div>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent
                      className="w-[var(--radix-dropdown-menu-trigger-width)] max-h-60 bg-popover border-border"
                      align="start"
                      sideOffset={8}
                    >
                      {availableTopics.map((topicOption) => (
                        <DropdownMenuCheckboxItem
                          key={topicOption}
                          checked={selectedTopics.includes(topicOption)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setSelectedTopics((prev) => [
                                ...prev,
                                topicOption,
                              ]);
                            } else {
                              setSelectedTopics((prev) =>
                                prev.filter((t) => t !== topicOption),
                              );
                            }
                          }}
                        >
                          {topicOption}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Difficulty
                  </label>
                  <Select value={difficulty} onValueChange={setDifficulty}>
                    <SelectTrigger className="w-full bg-background border border-input shadow-sm text-foreground rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring transition-all">
                      <SelectValue placeholder="Select difficulty" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Easy (Intern)">
                        Easy (Intern)
                      </SelectItem>
                      <SelectItem value="Medium (Junior/Mid)">
                        Medium (Junior/Mid)
                      </SelectItem>
                      <SelectItem value="Hard (Senior)">
                        Hard (Senior)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Duration
                  </label>
                  <Select value={duration} onValueChange={setDuration}>
                    <SelectTrigger className="w-full bg-background border border-input shadow-sm text-foreground rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring transition-all">
                      <SelectValue placeholder="Select duration" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Short (15m)">Short (15m)</SelectItem>
                      <SelectItem value="Medium (30m)">Medium (30m)</SelectItem>
                      <SelectItem value="Long (45m)">Long (45m)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Interviewer Tone
                  </label>
                  <Select value={tone} onValueChange={setTone}>
                    <SelectTrigger className="w-full bg-background border border-input shadow-sm text-foreground rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring transition-all">
                      <SelectValue placeholder="Select tone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Strict">Strict</SelectItem>
                      <SelectItem value="Casual">Casual</SelectItem>
                      <SelectItem value="Friendly">Friendly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <details className="group rounded-lg border border-input bg-background/50 px-4 py-3">
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground uppercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                  Paste a job description (optional)
                </summary>
                <div className="mt-3 space-y-2">
                  <label htmlFor="jd-text" className="text-sm text-muted-foreground">
                    Questions will be tailored to this role and your resume.
                  </label>
                  <textarea
                    id="jd-text"
                    value={jdText}
                    onChange={(e) => setJdText(e.target.value)}
                    maxLength={JD_MAX_CHARS}
                    rows={6}
                    disabled={isStarting}
                    placeholder="Paste the job description here…"
                    className="w-full bg-background border border-input shadow-sm text-foreground rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring transition-all disabled:opacity-60"
                  />
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span aria-live="polite">
                      {jdText.length} / {JD_MAX_CHARS}
                    </span>
                    {jdText && (
                      <button
                        type="button"
                        onClick={() => setJdText("")}
                        disabled={isStarting}
                        className="font-bold text-primary hover:text-primary/80 disabled:opacity-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </details>

              <InterviewerChoice value={interviewer} onChange={chooseInterviewer} disabled={isStarting} />

              <div className="pt-4 flex flex-col items-center gap-6">
                <Button
                  ref={buttonRef}
                  onClick={startSimulation}
                  onMouseMove={handleMouseMove}
                  disabled={isStarting || outOfQuota}
                  aria-describedby={quota ? "quota-status" : undefined}
                  className="group relative overflow-hidden w-full md:w-2/3 h-16 text-lg font-bold rounded-full bg-primary hover:bg-primary/90 text-primary-foreground transition-all duration-300 shadow-[0_8px_20px_rgba(249,115,22,0.3)] hover:shadow-[0_12px_25px_rgba(249,115,22,0.4)] disabled:opacity-70 disabled:cursor-not-allowed border-none"
                >
                  <div className="relative z-10 flex items-center justify-center gap-3">
                    {isStarting ? (
                      <>
                        <div className="w-6 h-6 border-4 border-white/30 border-t-white rounded-full animate-spin" />
                        PREPARING INTERVIEW...
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-6 h-6 fill-white/20 text-white" />
                        START SIMULATION
                      </>
                    )}
                  </div>
                </Button>

                {quota && (
                  <p
                    id="quota-status"
                    aria-live="polite"
                    className={`-mt-3 text-center text-sm font-medium ${outOfQuota ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    {quotaText(quota)}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-muted-foreground bg-background/50 px-6 py-3 rounded-full border border-border shadow-sm">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-2 h-2 rounded-full ${micStatus === "ready" ? "bg-emerald-500 animate-pulse" : micStatus === "testing" ? "bg-yellow-500 animate-pulse" : "bg-destructive"}`}
                    />
                    <Mic className="w-4 h-4 text-muted-foreground" />
                    <span>
                      {micStatus === "ready"
                        ? "Microphone Ready"
                        : micStatus === "testing"
                          ? "Testing Mic..."
                          : "Mic Denied"}
                    </span>
                  </div>
                  <div className="w-1 h-1 rounded-full bg-border hidden sm:block" />
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-2 h-2 rounded-full ${camStatus === "ready" ? "bg-emerald-500 animate-pulse" : camStatus === "testing" ? "bg-yellow-500 animate-pulse" : "bg-destructive"}`}
                    />
                    <Video className="w-4 h-4 text-muted-foreground" />
                    <span>
                      {camStatus === "ready"
                        ? "Camera Ready"
                        : camStatus === "testing"
                          ? "Testing Cam..."
                          : "Cam Denied"}
                    </span>
                  </div>
                  <div className="w-1 h-1 rounded-full bg-border hidden sm:block" />
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-2 h-2 rounded-full ${latency ? "bg-emerald-500 animate-pulse" : "bg-yellow-500 animate-pulse"}`}
                    />
                    <Wifi className="w-4 h-4 text-muted-foreground" />
                    <span>
                      {latency ? `${latency}ms Latency` : "Testing Ping..."}
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Analytics Bento Grid */}
        <div>
          <h3 className="text-lg font-bold mb-4 tracking-tight text-foreground">
            Your Performance Analytics
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Left: 2x2 Stat Cards */}
            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card className="bg-card/80 border-border shadow-md backdrop-blur-md relative overflow-hidden">
                {loading && (
                  <div className="absolute inset-0 bg-background/50 backdrop-blur-sm z-10 flex items-center justify-center">
                    <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                  </div>
                )}
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-muted-foreground uppercase flex items-center justify-between">
                    Avg. Interview Score
                    <Brain className="w-4 h-4 text-primary" />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-black text-foreground">
                    {stats.confidenceScore}%
                  </div>
                  <Progress
                    value={stats.confidenceScore}
                    className="mt-3 h-1.5 bg-muted [&>div]:bg-primary"
                  />
                  <p className="text-[10px] text-muted-foreground mt-3 font-medium leading-tight">
                    Based on recent performance scores.
                  </p>
                </CardContent>
              </Card>

              <Card className="bg-card/80 border-border shadow-md backdrop-blur-md relative overflow-hidden">
                {loading && (
                  <div className="absolute inset-0 bg-background/50 backdrop-blur-sm z-10 flex items-center justify-center">
                    <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
                  </div>
                )}
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-muted-foreground uppercase flex items-center justify-between">
                    Focus / Gaze Score
                    <Eye className="w-4 h-4 text-amber-500" />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-black text-foreground">
                    {stats.gazeScore}%
                  </div>
                  <Progress
                    value={stats.gazeScore}
                    className="mt-3 h-1.5 bg-muted [&>div]:bg-amber-500"
                  />
                  <p className="text-[10px] text-muted-foreground mt-3 font-medium leading-tight">
                    Eye contact and attention tracking.
                  </p>
                </CardContent>
              </Card>

              <Card className="bg-card/80 border-border shadow-md backdrop-blur-md relative overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-muted-foreground uppercase flex items-center justify-between">
                    Resume Status
                    <FileText className="w-4 h-4 text-primary" />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    <div className="text-2xl font-black text-muted">
                      ...
                    </div>
                  ) : hasResume ? (
                    <>
                      <div className="text-2xl font-black text-emerald-500">
                        Parsed & Ready
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-3 font-medium leading-tight">
                        AI will tailor questions based on your background.
                      </p>
                    </>
                  ) : userData?.has_resume ? (
                    <>
                      <div className="text-2xl font-black text-destructive">
                        {userData.resume_status === "processing" ? "Parsing…" : "Not Parsed"}
                      </div>
                      <button
                        onClick={retryResumeParsing}
                        disabled={isRetryingParse}
                        className="text-xs font-bold text-primary mt-3 hover:text-primary/80 transition-colors disabled:opacity-50"
                      >
                        {isRetryingParse ? "Parsing your resume…" : "Retry parsing →"}
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-black text-destructive">
                        Not Uploaded
                      </div>
                      <button
                        onClick={() => router.push("/profile")}
                        className="text-xs font-bold text-primary mt-3 hover:text-primary/80 transition-colors"
                      >
                        Upload Resume →
                      </button>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-card/80 border-border shadow-md backdrop-blur-md relative overflow-hidden">
                {loading && (
                  <div className="absolute inset-0 bg-background/50 backdrop-blur-sm z-10 flex items-center justify-center">
                    <div className="w-5 h-5 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin"></div>
                  </div>
                )}
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-muted-foreground uppercase flex items-center justify-between">
                    Mocks Completed
                    <History className="w-4 h-4 text-muted-foreground" />
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-black text-foreground">
                    {stats.totalMocks}
                  </div>
                  <p className="text-xs text-muted-foreground mt-3 font-medium">
                    Total successful interviews completed.
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Right: Streak Calendar */}
            <Card className="bg-card/80 border-border shadow-xl backdrop-blur-xl rounded-[2rem] relative overflow-hidden flex flex-col">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-muted-foreground uppercase flex items-center justify-between">
                  Interview Streak
                  <Flame className="w-4 h-4 text-primary" />
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col">
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-3xl font-black text-foreground flex items-center gap-2">
                    🔥 {stats.streak} Days
                  </span>
                </div>

                {/* Calendar Grid */}
                <StreakCalendar recentInterviews={recentInterviews} />

                <p className="text-xs text-muted-foreground font-medium mt-auto pt-3">
                  Practice daily to build your streak!
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Recent Interviews List */}
        <div>
          <h3 className="text-lg font-bold mb-4 tracking-tight text-foreground">
            Recent Sessions
          </h3>
          <Card className="bg-card/80 border-border shadow-md backdrop-blur-md overflow-hidden relative min-h-[150px] rounded-xl">
            {loading && (
              <div className="absolute inset-0 bg-background/60 backdrop-blur-sm z-10 flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                <span className="text-sm font-medium text-muted-foreground">
                  Loading history...
                </span>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-muted-foreground uppercase bg-muted/50 border-b border-border">
                  <tr>
                    <th className="px-6 py-4 font-bold">Date</th>
                    <th className="px-6 py-4 font-bold">Type</th>
                    <th className="px-6 py-4 font-bold">Persona</th>
                    <th className="px-6 py-4 font-bold text-center">Score</th>
                    <th className="px-6 py-4 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading &&
                    recentInterviews.map((interview) => (
                      <tr
                        key={interview.id}
                        className="border-b border-border/50 last:border-0 hover:bg-muted/50 transition-colors"
                      >
                        <td className="px-6 py-4 text-muted-foreground font-medium whitespace-nowrap">
                          {interview.date}
                        </td>
                        <td className="px-6 py-4 text-foreground font-medium">
                          {interview.type}
                        </td>
                        <td className="px-6 py-4">
                          <Badge
                            variant="outline"
                            className="border-border bg-background text-muted-foreground font-semibold"
                          >
                            {interview.persona}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 font-black text-center text-base">
                          {interview.status === "completed" ? (
                            <span
                              className={
                                interview.rawScore > 85
                                  ? "text-emerald-500"
                                  : "text-primary"
                              }
                            >
                              {interview.score}
                            </span>
                          ) : (
                            <Badge
                              variant="outline"
                              className={`${STATUS_TONE_CLASS[STATUS_BADGE[normalizeStatus(interview.status)].tone]} font-semibold`}
                            >
                              {STATUS_BADGE[normalizeStatus(interview.status)].label}
                            </Badge>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {interview.status === "completed" &&
                          interview.reportId ? (
                            <Button
                              variant="default"
                              size="sm"
                              className="h-8 shadow-[0_4px_10px_rgba(249,115,22,0.2)] bg-primary hover:bg-primary/90 text-primary-foreground rounded-full font-bold px-4"
                              onClick={() =>
                                router.push(`/report/${interview.reportId}`)
                              }
                            >
                              View Report
                            </Button>
                          ) : canResume(normalizeStatus(interview.status)) ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 shadow-sm border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted rounded-full font-bold px-4 transition-colors"
                              onClick={() =>
                                router.push(`/interview/${interview.id}`)
                              }
                            >
                              Resume/Retry
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {!loading && recentInterviews.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <History className="w-8 h-8 text-muted-foreground/50" />
                          <p className="text-muted-foreground font-bold">
                            No interviews completed yet.
                          </p>
                          <p className="text-muted-foreground/70 text-xs font-medium text-balance max-w-sm mt-1">
                            When you complete your first mock interview, your
                            details and report will show up here.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
