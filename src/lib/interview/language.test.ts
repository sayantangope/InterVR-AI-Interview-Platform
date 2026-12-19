import assert from "node:assert/strict";
import { test } from "node:test";
import { inferLanguageFromTopic } from "./language";

test("topic keywords choose the editor language, defaulting to JavaScript", () => {
  assert.equal(inferLanguageFromTopic("Django REST"), "python");
  assert.equal(inferLanguageFromTopic("Spring Boot"), "java");
  assert.equal(inferLanguageFromTopic("Java"), "java");
  assert.equal(inferLanguageFromTopic("JavaScript fundamentals"), "javascript");
  assert.equal(inferLanguageFromTopic("React and Next.js"), "typescript");
  assert.equal(inferLanguageFromTopic("C++ systems"), "cpp");
  assert.equal(inferLanguageFromTopic("Golang services"), "go");
  assert.equal(inferLanguageFromTopic(""), "javascript");
});
