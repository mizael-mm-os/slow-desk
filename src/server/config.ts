import { z } from "zod";

const loopback = ["127.0.0.1", "localhost", "[::1]"];
const origin = z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin);
const isLoopback = (url: string) => loopback.includes(new URL(url).hostname);
const contact = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .url({ protocol: /^https$/ })
    .max(300)
    .refine((url) => URL.canParse(url) && !new URL(url).username && !new URL(url).password, "CONTACT_URL cannot carry a user or password.")
    .optional(),
);
const count = (standard: number, most: number) => z.coerce.number().int().min(1).max(most).default(standard);

const looksInvented = (secret: string) => /fake|example|change|secret|password/i.test(secret) || new Set(secret).size < 10;

const schema = z
  .object({
    STORE_MODE: z.enum(["local", "public"]),
    STORE_URL: origin,
    INTERNAL_URL: origin,
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    LAB_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    NOTICE_SECRET: z.string().min(32),
    LIMIT_SECRET: z.string().min(32),
    SHOP_SECRET: z.string().min(32),
    TRUSTED_PROXY: z.enum(["none", "nginx"]).optional(),
    MAX_SHOPS: count(2000, 100_000),
    SHOPS_PER_ADDRESS: count(30, 10_000),
    LIMIT_MULTIPLIER: count(1, 1000),
    CONTACT_URL: contact,
  })
  .refine((config) => config.STORE_MODE !== "local" || isLoopback(config.STORE_URL), "With STORE_MODE=local, STORE_URL must point to this machine.")
  .refine((config) => isLoopback(config.INTERNAL_URL), "INTERNAL_URL must point to this machine.")
  .refine((config) => new URL(config.DATABASE_URL).pathname !== new URL(config.LAB_DATABASE_URL).pathname, "The lab needs its own database.")
  .superRefine((config, context) => {
    if (config.STORE_MODE !== "public") return;
    const secrets = [config.NOTICE_SECRET, config.LIMIT_SECRET, config.SHOP_SECRET];
    const passwords = [config.DATABASE_URL, config.LAB_DATABASE_URL].map((url) => new URL(url).password);
    const problems = [
      !config.STORE_URL.startsWith("https://") && "STORE_URL must use https.",
      !config.TRUSTED_PROXY && "TRUSTED_PROXY must be set to none or nginx. See docs/running.md.",
      config.LIMIT_MULTIPLIER !== 1 && "LIMIT_MULTIPLIER is only for local tests.",
      secrets.some(looksInvented) && "A secret looks like the example. Generate random ones.",
      new Set(secrets).size !== secrets.length && "Each secret must be different.",
      passwords.some((password) => password.length < 16 || looksInvented(password)) && "The database password is short or looks like the example.",
    ];
    for (const message of problems) if (message) context.addIssue({ code: "custom", message: `With STORE_MODE=public: ${message}` });
  })
  .transform((config) => ({ ...config, TRUSTED_PROXY: config.TRUSTED_PROXY ?? ("none" as const) }));

export type Config = z.infer<typeof schema>;

export function parseConfig(environment: Record<string, string | undefined>): Config {
  if (Object.values(environment).some((value) => /(?:^|[^a-z])(?:sk|rk|pk)_live_/i.test(value ?? ""))) {
    throw new Error("A production payment key was found. This demo store refuses to start with it.");
  }
  const parsed = schema.safeParse(environment);
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

let current: Config | undefined;

export function config() {
  current ??= parseConfig(process.env);
  return current;
}
