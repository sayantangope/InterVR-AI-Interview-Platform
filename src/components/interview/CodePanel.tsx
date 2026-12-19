import { AnimatePresence, motion } from "framer-motion";
import CodeSandbox, { type CodeAnalysis } from "@/components/CodeSandbox";

interface CodePanelProps {
  /** Before the interview starts the workspace is only a placeholder. */
  ready: boolean;
  language: string;
  questionContext: string;
  isAnalyzing: boolean;
  analysis: CodeAnalysis | null;
  onCodeSubmit: (code: string, language: string) => void;
}

/** Right-hand coding workspace of the split layout. */
export default function CodePanel({ ready, language, questionContext, isAnalyzing, analysis, onCodeSubmit }: CodePanelProps) {
  if (ready) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-muted-foreground">
        Your coding workspace will open when the interview starts.
      </div>
    );
  }
  return (
    <AnimatePresence>
      <motion.div
        key="sandbox"
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 20 }}
        transition={{ duration: 0.3 }}
        className="h-full"
      >
        <CodeSandbox
          language={language}
          questionContext={questionContext}
          onCodeSubmit={onCodeSubmit}
          isAnalyzing={isAnalyzing}
          analysisResult={analysis}
        />
      </motion.div>
    </AnimatePresence>
  );
}

/** Shown under the answer controls while a code counter-question awaits a spoken answer. */
export function CodeCounterBanner({ question }: { question: string }) {
  return (
    <div className="bg-primary/10 border border-primary/40 rounded-xl p-4 text-sm text-primary">
      <p className="font-bold mb-1">📣 Answer verbally:</p>
      <p className="font-medium">{question}</p>
    </div>
  );
}
