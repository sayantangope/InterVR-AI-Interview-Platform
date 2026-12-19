/** Pick the code editor's language from the interview topic (first match wins). */
export function inferLanguageFromTopic(topic: string): string {
  const t = topic.toLowerCase();
  if (t.includes("python") || t.includes("django") || t.includes("flask"))
    return "python";
  if ((t.includes("java") && !t.includes("javascript")) || t.includes("spring"))
    return "java";
  if (t.includes("typescript") || t.includes("next") || t.includes("react"))
    return "typescript";
  if (t.includes("c++") || t.includes("cpp"))
    return "cpp";
  if (t.includes("go") || t.includes("golang"))
    return "go";
  return "javascript";
}
