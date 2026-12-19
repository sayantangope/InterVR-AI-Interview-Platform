/** Difficulty levels a session can have, easiest first. Shared by the API schema, the setup form and "practise this next". */
export const DIFFICULTIES = ["Easy (Intern)", "Medium (Junior/Mid)", "Hard (Senior)"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
