import type { Question } from "@/lib/interview/machine";

interface QuestionPanelProps {
  question: Question;
  /** Zero-based question index. */
  index: number;
  isFollowup: boolean;
  followupText: string;
}

export default function QuestionPanel({ question, index, isFollowup, followupText }: QuestionPanelProps) {
  return (
    <div className="w-full bg-card/80 border border-border shadow-sm rounded-2xl p-6 space-y-3 backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-primary">
          {isFollowup ? "Follow-up" : `Question ${index + 1}`}
        </span>
        <span className="text-xs px-2 py-0.5 bg-muted rounded-full text-muted-foreground font-medium border border-border">
          {question.category}
        </span>
        <span className="text-xs px-2 py-0.5 bg-muted rounded-full text-muted-foreground font-medium border border-border">
          {question.difficulty}
        </span>
      </div>
      <p className="text-foreground text-lg font-bold leading-relaxed">
        {isFollowup ? followupText : question.question}
      </p>
    </div>
  );
}
