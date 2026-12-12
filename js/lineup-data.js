// The benchmark's lineup as planned, whether or not each system has forecasts yet: every
// general-purpose agent (configs/agents, active and pending), the forecasting agents to be run
// from X_d, and the foundation models of af/tsfm.py. The overview's "What we compare" and the
// methods page's cards read it; update it when the lineup changes.

// Each agent program's own page (npm's homepage field, or the maker's page when npm has none).
export const AGENT_LINKS = {
  "Codex": "https://github.com/openai/codex",
  "Claude Code": "https://github.com/anthropics/claude-code",
  "Antigravity CLI": "https://antigravity.google/cli",
  "Grok Build": "https://www.npmjs.com/package/@xai-official/grok",
  "Kimi Code": "https://github.com/MoonshotAI/kimi-code",
  "Qwen Code": "https://github.com/QwenLM/qwen-code",
  "Muse": "https://dev.meta.ai/products/muse-code",
  "OpenClaw": "https://github.com/openclaw/openclaw",
};

// [system id, agent, model, developer of the model]
export const AGENTS = [
  ["codex-cli-gpt-6.2-sol", "Codex", "GPT-6.2 Sol", "OpenAI"],
  ["codex-cli-gpt-6.2-astra", "Codex", "GPT-6.2 Astra", "OpenAI"],
  ["codex-cli-gpt-6-sol", "Codex", "GPT-6 Sol", "OpenAI"],
  ["codex-cli-gpt-5.6-sol", "Codex", "GPT-5.6 Sol", "OpenAI"],
  ["claude-code-claude-opus-5-5", "Claude Code", "Claude Opus 5.5", "Anthropic"],
  ["antigravity-cli-gemini-4-neon", "Antigravity CLI", "Gemini 4 Neon", "Google"],
  ["grok-build-grok-4.6", "Grok Build", "Grok 4.6", "xAI"],
  ["kimi-code-kimi-k3.1-pro", "Kimi Code", "Kimi K3.1 Pro", "Moonshot AI"],
  ["qwen-code-qwen4-max", "Qwen Code", "Qwen4 Max", "Alibaba"],
  ["muse-code-muse-wonder-1.0", "Muse", "Muse Wonder 1.0", "Meta"],
  ["openclaw-cli-deepseek-v4-flash", "OpenClaw", "DeepSeek V4.1 Flash", "DeepSeek"],
];

// [system id, name, developer, what it does, project page]
export const FORECASTING_AGENTS = [
  ["moirai-agent-gpt-6.2-sol", "MoiraiAgent", "Salesforce AI Research",
    "Salesforce's context-aware forecasting agent (the public research version). It reads the history of the series, the task's covariates as text and what the Context Scout found, can call Chronos-2 and a Python sandbox as tools, and writes the forecast.", "https://github.com/SalesforceAIResearch/uni2ts/tree/main/project/moirai-agent"],
  ["timeclaw-gpt-6.2-sol", "TimeClaw", "University of Illinois",
    "A forecasting agent that inspects the history with statistical tools and writes the quantiles itself, from the history, the covariates as text and what the Context Scout found, in the Context-is-Key format.", "https://github.com/iDEA-iSAIL-Lab-UIUC/TimeClaw"],
  ["timecopilot-gpt-6.2-sol", "TimeCopilot", "TimeCopilot",
    "An open-source forecasting agent that compares statistical models on the history of the series by cross-validation, picks one, and explains its choice. The quantiles come from the chosen model. It takes no text, so it gets nothing from the Context Scout.", "https://timecopilot.dev/"],
];

// [system id, name, model page (the weights af/tsfm.py pins), developer]
export const TSFMS = [
  ["chronos-3", "Chronos-3", "https://huggingface.co/amazon/chronos-3-large", "Amazon"],
  ["chronos-2", "Chronos-2", "https://huggingface.co/amazon/chronos-2", "Amazon"],
  ["timesfm-3", "TimesFM-3", "https://huggingface.co/google/timesfm-3.0-pytorch", "Google"],
  ["timestral-209m", "Timestral-209M", "https://huggingface.co/mistralai/Timestral-209M", "Mistral AI"],
  ["t0-gamma", "t0-gamma", "https://huggingface.co/theforecastingcompany/t0-gamma", "The Forecasting Company"],
  ["tirex-2", "TiRex-2", "https://huggingface.co/NX-AI/TiRex-2", "NXAI"],
  ["simons-297m", "Simons-297M", "https://huggingface.co/abel-lab/Simons-297M", "Abel AI"],
  ["toto-2-univariate", "Toto 2.0", "https://huggingface.co/Datadog/Toto-2.0-1B", "Datadog"],
  ["flowstate-r1.1-univariate", "FlowState r1.1", "https://huggingface.co/ibm-granite/granite-timeseries-flowstate-r1", "IBM"],
  ["ci-proto", "ci-proto", "https://huggingface.co/ContinuousIntelligence/ci-proto", "Continuous Intelligence"],
  ["timeh2o-v1", "TimeH2O-v1", "https://huggingface.co/h2oai/timeh2o-v1", "H2O.ai"],
  ["chakrats-os-10m", "ChakraTS-OS-10M", "https://huggingface.co/yhatlabs/ChakraTS-OS-10M", "YHat Labs"],
];

/** The agents grouped by their agent program, in order: [agent, [[id, model], ...]]. */
export const agentGroups = () => [...AGENTS.reduce((groups, [id, agent, model]) =>
  groups.set(agent, [...(groups.get(agent) || []), [id, model]]), new Map())];
