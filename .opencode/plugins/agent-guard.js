// The agent guard's OpenCode adapter: each tool call goes to the same `decide` Claude Code's
// PreToolUse hook uses (scripts/dev/agent-guard.mjs). A refusal is a throw, which OpenCode shows
// the model as the tool's result. docs/agent-safety.md
import { decide, fromOpencode, gitContext } from '../../scripts/dev/agent-guard.mjs';

export const AgentGuard = async ({ directory }) => ({
  'tool.execute.before': async (input, output) => {
    const ctx = gitContext(directory ?? process.cwd());
    for (const call of fromOpencode(input.tool, output.args)) {
      const why = decide(call, ctx);
      if (why)
        throw new Error(`The agent guard refused this: it ${why}. See docs/agent-safety.md.`);
    }
  },
});
