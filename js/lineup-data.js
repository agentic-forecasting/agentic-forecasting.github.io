// The benchmark's lineup as planned, whether or not each system has forecasts yet: every
// general-purpose agent (configs/agents, active and pending), the forecasting agents to be run
// from X_d, and the foundation models of af/tsfm.py. The overview's "What we compare" and the
// methods page's cards read it; update it when the lineup changes.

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

// [system id, name, developer, what it does]
export const FORECASTING_AGENTS = [
  ["moirai-agent-gpt-6.2-sol", "MoiraiAgent", "Salesforce AI Research",
    "Salesforce's context-aware forecasting agent (the public research version). It reads the history of the series, the task's covariates as text and what the Context Scout found, can call Chronos-2 and a Python sandbox as tools, and writes the forecast."],
  ["timeclaw-gpt-6.2-sol", "TimeClaw", "University of Illinois",
    "A forecasting agent that inspects the history with statistical tools and writes the quantiles itself, from the history, the covariates as text and what the Context Scout found, in the Context-is-Key format."],
  ["timecopilot-gpt-6.2-sol", "TimeCopilot", "TimeCopilot",
    "An open-source forecasting agent that compares statistical models on the history of the series by cross-validation, picks one, and explains its choice. The quantiles come from the chosen model. It takes no text, so it gets nothing from the Context Scout."],
];

// [system id, name]
export const TSFMS = [
  ["chronos-3", "Chronos-3"], ["timesfm-3", "TimesFM-3"], ["timestral-209m", "Timestral-209M"], ["t0-gamma", "t0-gamma"],
  ["tirex-2", "TiRex-2"], ["simons-297m", "Simons-297M"], ["toto-2-univariate", "Toto 2.0"], ["flowstate-r1.1-univariate", "FlowState r1.1"],
  ["ci-proto", "ci-proto"], ["timeh2o-v1", "TimeH2O-v1"], ["chakrats-os-10m", "ChakraTS-OS"],
];

/** The agents grouped by their agent program, in order: [agent, [[id, model], ...]]. */
export const agentGroups = () => [...AGENTS.reduce((groups, [id, agent, model]) =>
  groups.set(agent, [...(groups.get(agent) || []), [id, model]]), new Map())];
