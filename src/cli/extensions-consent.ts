import fsSync from "node:fs";
import readline from "node:readline";

// The one y/N answer in front of `litopencode extensions install|update|remove` and in front of the pack offer at the
// end of `litopencode install`. Only an explicit y or yes counts; Enter, end of input and any other text are No.
// LITOPENCODE_EXTENSIONS_PROMPT=1 makes a piped stdin count as a person's terminal (a test hook, like
// LITOPENCODE_AGENT_FILE_PROMPT); =0 turns the question off.

export type ExtensionsIo = {
  /** A person is at a terminal and may be asked. False for CI, a pipe, --json and every non-TTY run. */
  readonly interactive: boolean;
  /** Prints `shown` (the plan), then asks `question` and returns whether the answer was an explicit yes. */
  ask(shown: string, question: string): Promise<boolean>;
};

type Tty = { readonly isTTY?: boolean };

/** Whether this process may ask: two terminals and no CI, or the explicit hook. */
export function extensionsTerminal(env: NodeJS.ProcessEnv, stdin: Tty = process.stdin, stdout: Tty = process.stdout): boolean {
  if (env.LITOPENCODE_EXTENSIONS_PROMPT === "1") return true;
  if (env.LITOPENCODE_EXTENSIONS_PROMPT === "0") return false;
  return stdin.isTTY === true && stdout.isTTY === true && env.CI === undefined;
}

export function isYes(answer: string): boolean {
  return /^\s*y(?:es)?\s*$/iu.test(answer);
}

let pipedLines: string[] | undefined;

/** One line of answer. A terminal is read live; a pipe is read whole once and handed out line by line. */
async function readAnswer(prompt: string): Promise<string> {
  if (process.stdin.isTTY === true) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await new Promise<string>((resolve) => {
        rl.once("close", () => resolve(""));
        rl.question(prompt, (line) => resolve(line));
      });
    } finally {
      rl.close();
    }
  }
  process.stdout.write(prompt);
  pipedLines ??= (() => {
    try {
      return fsSync.readFileSync(0, "utf8").split(/\r?\n/u);
    } catch {
      return [];
    }
  })();
  return pipedLines.shift() ?? "";
}

/** The plain-text question for a person at a terminal. */
export function terminalExtensionsIo(env: NodeJS.ProcessEnv = process.env): ExtensionsIo {
  return {
    interactive: extensionsTerminal(env),
    async ask(shown: string, question: string): Promise<boolean> {
      if (shown !== "") process.stdout.write(`${shown}\n\n`);
      const answer = await readAnswer(question);
      if (process.stdin.isTTY !== true) process.stdout.write("\n");
      return isYes(answer);
    }
  };
}
