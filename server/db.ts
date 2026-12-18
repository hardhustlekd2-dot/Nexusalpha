import dns from "dns";
import { MongoClient, Db, Collection, MongoClientOptions } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

export interface UserDoc {
  id: string;
  username: string;
  passwordHash: string;
  displayName: string;
  referralCode?: string | null;
  createdAt: number;
}

export interface PortfolioDoc {
  userId: string;
  usdtBalance: number;
  fundingUsdt: number;
  copyUsdt: number;
  earnUsdt: number;
  updatedAt: number;
}

export interface SpotBalanceDoc {
  id: string;
  userId: string;
  asset: string;
  amount: number;
  updatedAt: number;
}

export interface PositionDoc {
  id: string;
  userId: string;
  symbol: string;
  side: "long" | "short";
  entryPrice: number;
  size: number;
  leverage: number;
  margin: number;
  marginType: "cross" | "isolated";
  stopLoss: number | null;
  takeProfit: number | null;
  liquidationPrice: number;
  createdAt: number;
}

export interface OrderDoc {
  id: string;
  userId: string;
  symbol: string;
  side: string;
  type: string;
  mode: "spot" | "futures";
  marginType: "cross" | "isolated";
  leverage: number;
  price: number;
  size: number;
  filled: number;
  takeProfit: number | null;
  stopLoss: number | null;
  status: "open" | "filled" | "cancelled";
  createdAt: number;
}

export interface OrderHistoryDoc {
  id: string;
  userId: string;
  symbol: string;
  side: string;
  type: string;
  mode: "spot" | "futures";
  leverage: number;
  price: number;
  size: number;
  realizedPnl: number;
  status: "filled" | "cancelled" | "closed";
  timestamp: number;
}

export interface TransferDoc {
  id: string;
  userId: string;
  asset: string;
  amount: number;
  fromAccount: string;
  toAccount: string;
  timestamp: number;
}

export interface NotificationDoc {
  id: string;
  userId: string;
  type: "info" | "success" | "warning" | "error";
  category: string;
  title: string;
  message: string;
  isRead: boolean;
  link: string | null;
  createdAt: number;
}

export interface UserSessionDoc {
  id: string;
  userId: string;
  token: string;
  userAgent: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
}

export interface PriceAlertDoc {
  id: string;
  userId: string;
  symbol: string;
  targetPrice: number;
  condition: "above" | "below";
  active: boolean;
  triggered: boolean;
  createdAt: number;
}

export interface UserPreferencesDoc {
  userId: string;
  favorites: string[];
  theme: "dark" | "light";
  soundEnabled: boolean;
  chartTimeframe: string;
  activeSymbol: string;
  favTimeframes?: string[];
  chartDrawings?: Record<string, any[]>;
  updatedAt: number;
}

export interface PortfolioSnapshotDoc {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD (UTC)
  balance: number;
  spotValue: number;
  futuresValue: number;
  earnValue: number;
  fundingValue: number;
  updatedAt: number;
}

export interface SystemMetadataDoc {
  key: string;
  version: string;
  engine: string;
  collections: string[];
  deployedOn: string;
  initializedAt: number;
  updatedAt: number;
}

export interface MongoCollections {
  users: Collection<UserDoc>;
  portfolios: Collection<PortfolioDoc>;
  spotBalances: Collection<SpotBalanceDoc>;
  positions: Collection<PositionDoc>;
  orders: Collection<OrderDoc>;
  orderHistory: Collection<OrderHistoryDoc>;
  transfers: Collection<TransferDoc>;
  notifications: Collection<NotificationDoc>;
  userSessions: Collection<UserSessionDoc>;
  priceAlerts: Collection<PriceAlertDoc>;
  userPreferences: Collection<UserPreferencesDoc>;
  portfolioSnapshots: Collection<PortfolioSnapshotDoc>;
  systemMetadata: Collection<SystemMetadataDoc>;
}

export class DbUnavailableError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = "DbUnavailableError";
  }
}

export function cleanEnvString(val: string | undefined): string {
  if (!val) return "";
  let s = val.trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function normalizeMongoUri(raw: string | undefined): string {
  let s = cleanEnvString(raw);
  if (!s) return "";
  // Check for unresolved Railway template placeholder syntax
  if (s.includes("${{") && s.includes("}}")) {
    console.warn(`[MongoDB] Warning: Environment variable contains unexpanded Railway template placeholder: ${s}`);
    return "";
  }
  if (/^mongodb\+srv:\/\//i.test(s)) {
    return `mongodb+srv://${s.slice("mongodb+srv://".length)}`;
  }
  if (/^mongodb:\/\//i.test(s)) {
    return `mongodb://${s.slice("mongodb://".length)}`;
  }
  // Auto-prepend mongodb:// if railway.internal, rlwy.net, host:port, or credentials are detected
  if (
    s.includes(".railway.internal") ||
    s.includes("rlwy.net") ||
    s.includes("@") ||
    /:\d+(?:\/|$|\?)/.test(s)
  ) {
    return `mongodb://${s}`;
  }
  return s;
}

export function resolveDatabaseName(uri: string): string {
  const envName = cleanEnvString(
    process.env.MONGODB_DB_NAME ||
      process.env.MONGODATABASE ||
      process.env.MONGO_DATABASE ||
      process.env.MONGO_DB_NAME ||
      process.env.MONGODB_DATABASE
  );
  if (envName && envName !== "admin") return envName;

  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/i);
  if (match && match[1]) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      if (decoded && decoded !== "admin") return decoded;
    } catch {
      if (match[1].trim() && match[1].trim() !== "admin") return match[1].trim();
    }
  }
  return "";
}

export function buildMongoConnectionUri(rawUri: string, targetDb: string = ""): string {
  const uri = normalizeMongoUri(rawUri);
  if (!uri) return "";

  const isSrv = uri.startsWith("mongodb+srv://");
  const protocol = isSrv ? "mongodb+srv://" : "mongodb://";
  const rest = uri.slice(protocol.length);

  const [hostAndPath, queryPart = ""] = rest.split("?");
  const queryParams = new URLSearchParams(queryPart);

  // Authenticate against admin DB only if connecting to admin or root without explicit authSource
  if (hostAndPath.includes("@") && !queryParams.has("authSource")) {
    const slashIdx = hostAndPath.indexOf("/", hostAndPath.lastIndexOf("@"));
    const dbPath = slashIdx !== -1 ? hostAndPath.slice(slashIdx + 1).trim() : "";
    if (!dbPath || dbPath === "admin") {
      queryParams.set("authSource", "admin");
    }
  }

  // Ensure directConnection=true for standalone single-container Railway MongoDB instances
  if (
    !isSrv &&
    !hostAndPath.split("@").pop()?.includes(",") &&
    !queryParams.has("directConnection") &&
    !queryParams.has("replicaSet")
  ) {
    queryParams.set("directConnection", "true");
  }

  // Ensure path specifies the target application database (search '/' only after '@') if targetDb is provided
  const atIdx = hostAndPath.lastIndexOf("@");
  const slashIdx = hostAndPath.indexOf("/", atIdx >= 0 ? atIdx : 0);
  let formattedHostAndPath = hostAndPath;
  if (slashIdx === -1) {
    if (targetDb) {
      formattedHostAndPath = `${hostAndPath}/${targetDb}`;
    }
  } else {
    const existingDb = hostAndPath.slice(slashIdx + 1).trim();
    if ((!existingDb || existingDb === "admin") && targetDb) {
      formattedHostAndPath = `${hostAndPath.slice(0, slashIdx)}/${targetDb}`;
    }
  }

  const queryString = queryParams.toString();
  return `${protocol}${formattedHostAndPath}${queryString ? `?${queryString}` : ""}`;
}

export function isMongoAuthError(err: any): boolean {
  if (!err) return false;
  const code = err?.code;
  const codeName = String(err?.codeName || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return (
    code === 13 ||
    code === 18 ||
    codeName === "unauthorized" ||
    codeName === "authenticationfailed" ||
    msg.includes("requires authentication") ||
    msg.includes("authentication failed") ||
    msg.includes("not authorized") ||
    msg.includes("bad auth") ||
    msg.includes("auth error")
  );
}

export function hasMongoCredentials(uri: string): boolean {
  const afterProtocol = uri.replace(/^mongodb(?:\+srv)?:\/\//i, "");
  const authority = afterProtocol.split("/")[0]?.split("?")[0] || "";
  return authority.includes("@");
}

export function extractMongoCredentials(
  uri: string
): { user: string; password: string } | null {
  const afterProtocol = uri.replace(/^mongodb(?:\+srv)?:\/\//i, "");
  const authority = afterProtocol.split("/")[0]?.split("?")[0] || "";
  const atIdx = authority.lastIndexOf("@");
  if (atIdx <= 0) return null;
  const userInfo = authority.slice(0, atIdx);
  const colonIdx = userInfo.indexOf(":");
  if (colonIdx === -1) return null;
  try {
    const user = decodeURIComponent(userInfo.slice(0, colonIdx));
    const password = decodeURIComponent(userInfo.slice(colonIdx + 1));
    if (!user) return null;
    return { user, password };
  } catch {
    const user = userInfo.slice(0, colonIdx);
    const password = userInfo.slice(colonIdx + 1);
    if (!user) return null;
    return { user, password };
  }
}

export function injectMongoCredentials(
  uri: string,
  user: string,
  password: string
): string {
  if (!uri || hasMongoCredentials(uri) || !user || !password) return uri;
  const match = uri.match(/^(mongodb(?:\+srv)?:\/\/)(.*)$/i);
  if (!match) return uri;
  const withCreds = `${match[1]}${encodeURIComponent(user)}:${encodeURIComponent(password)}@${match[2]}`;
  return buildMongoConnectionUri(withCreds);
}

export function isInsideRailwayRuntime(): boolean {
  return Boolean(
    cleanEnvString(process.env.RAILWAY_ENVIRONMENT) ||
      cleanEnvString(process.env.RAILWAY_ENVIRONMENT_NAME) ||
      cleanEnvString(process.env.RAILWAY_ENVIRONMENT_ID) ||
      cleanEnvString(process.env.RAILWAY_SERVICE_ID) ||
      cleanEnvString(process.env.RAILWAY_SERVICE_NAME) ||
      cleanEnvString(process.env.RAILWAY_PROJECT_ID) ||
      cleanEnvString(process.env.RAILWAY_PRIVATE_DOMAIN) ||
      cleanEnvString(process.env.RAILWAY_DEPLOYMENT_ID)
  );
}

export function extractMongoHostname(uri: string): string {
  const afterProtocol = uri.replace(/^mongodb(?:\+srv)?:\/\//i, "");
  const withoutCreds = afterProtocol.includes("@")
    ? afterProtocol.slice(afterProtocol.lastIndexOf("@") + 1)
    : afterProtocol;
  const hostPortList = withoutCreds.split("/")[0]?.split("?")[0] || "";
  const firstHostPort = hostPortList.split(",")[0]?.trim() || "";
  if (firstHostPort.startsWith("[")) {
    const endBracket = firstHostPort.indexOf("]");
    return endBracket > 0 ? firstHostPort.slice(1, endBracket) : firstHostPort;
  }
  return firstHostPort.split(":")[0]?.trim() || "";
}

export function isInternalRailwayHost(hostname: string): boolean {
  return hostname.toLowerCase().endsWith(".railway.internal");
}

function isPublicRailwayProxyHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.includes("rlwy.net") || h.endsWith(".railway.app");
}

async function canResolveHostnameDns(hostname: string): Promise<boolean> {
  if (!hostname) return false;
  try {
    const records = await dns.promises.lookup(hostname, { all: true });
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}

function buildComponentMongoUri(
  hostRaw: string,
  portRaw: string,
  user: string,
  password: string,
  dbName: string
): string {
  let cleanHost = cleanEnvString(hostRaw).replace(/^mongodb(?:\+srv)?:\/\//i, "").split("/")[0]?.trim() || "";
  if (!cleanHost) return "";

  const hasExplicitPort =
    (cleanHost.startsWith("[") && /\]:\d+$/.test(cleanHost)) ||
    (!cleanHost.startsWith("[") && /:\d+$/.test(cleanHost));

  const hostWithPort = hasExplicitPort ? cleanHost : `${cleanHost}:${portRaw || "27017"}`;
  if (user && password) {
    return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(
      password
    )}@${hostWithPort}/${dbName}?authSource=admin&directConnection=true`;
  }
  return `mongodb://${hostWithPort}/${dbName}?directConnection=true`;
}

function findUnexpandedRailwayMongoTemplates(): string[] {
  const flagged: string[] = [];
  for (const [key, val] of Object.entries(process.env)) {
    const cleaned = cleanEnvString(val);
    if (!cleaned) continue;
    const isMongoKey = /mongo|database|^db_|_db_/i.test(key);
    const looksLikeMongoTemplate =
      cleaned.includes("${{") &&
      cleaned.includes("}}") &&
      (isMongoKey || /mongo|database|db_private/i.test(cleaned));
    if (looksLikeMongoTemplate) {
      flagged.push(key);
    }
  }
  return flagged;
}

export interface MongoEnvDiagnostics {
  runtime: "railway" | "external";
  railwayService: string | null;
  railwayEnvironment: string | null;
  detectedKeys: Array<{
    key: string;
    state: "uri" | "host-only" | "unexpanded-template" | "empty" | "other";
  }>;
}

export function getMongoEnvDiagnostics(): MongoEnvDiagnostics {
  const insideRailway = isInsideRailwayRuntime();
  const detectedKeys: MongoEnvDiagnostics["detectedKeys"] = [];

  for (const [key, val] of Object.entries(process.env)) {
    const cleaned = cleanEnvString(val);
    const isDbKey = /mongo|database|^db_|_db_|private_url/i.test(key);
    const hasMongoScheme = /^mongodb(\+srv)?:\/\//i.test(cleaned);
    if (!isDbKey && !hasMongoScheme) continue;

    let state: MongoEnvDiagnostics["detectedKeys"][number]["state"] = "other";
    if (!cleaned) {
      state = "empty";
    } else if (cleaned.includes("${{") && cleaned.includes("}}")) {
      state = "unexpanded-template";
    } else if (hasMongoScheme) {
      state = "uri";
    } else if (
      cleaned.includes(".railway.internal") ||
      cleaned.includes("rlwy.net") ||
      cleaned.includes("@") ||
      /:\d+(?:\/|$|\?)/.test(cleaned)
    ) {
      state = "host-only";
    }
    detectedKeys.push({ key, state });
  }

  return {
    runtime: insideRailway ? "railway" : "external",
    railwayService: cleanEnvString(process.env.RAILWAY_SERVICE_NAME) || null,
    railwayEnvironment:
      cleanEnvString(
        process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_ENVIRONMENT
      ) || null,
    detectedKeys: detectedKeys.sort((a, b) => a.key.localeCompare(b.key)),
  };
}

export function getMongoUriCandidates(): string[] {
  const insideRailway = isInsideRailwayRuntime();

  const dbPrivateVars = [
    // Primary private database variable provided dynamically by Railway in production
    process.env.DB_PRIVATE_URL,
    process.env.DBPRIVATEURL,
    process.env.DB_PRIVATE_URI,
    process.env.PRIVATE_DB_URL,
    process.env.RAILWAY_PRIVATE_DB_URL,
  ];

  const externalFallbackVars = [
    // Primary public database secret configured in Google AI Studio / external preview environments
    process.env.MONGO_PUBLIC_URL,
    process.env.MONGODB_PUBLIC_URL,
    process.env.DATABASE_PUBLIC_URL,
    process.env.DATABASE_URL,
    process.env.VITE_PUBLIC_DB_URL,
  ];

  const otherPrivateVars = [
    // Additional Private / Internal Railway variables
    process.env.MONGO_PRIVATE_URL,
    process.env.MONGOPRIVATEURL,
    process.env.MONGODB_PRIVATE_URL,
    process.env.MONGO_INTERNAL_URL,
    process.env.MONGODB_INTERNAL_URL,
    process.env.DATABASE_PRIVATE_URL,
    process.env.PRIVATE_DATABASE_URL,
    process.env.MONGO_URL_PRIVATE,
  ];

  const standardVars = [
    // Standard Railway / MongoDB URL variables
    process.env.MONGO_URL,
    process.env.MONGOURL,
    process.env.MONGODB_URI,
    process.env.MONGODB_URL,
    process.env.MONGO_URI,
    process.env.MONGO_CONNECTION_URL,
    process.env.MONGODB_CONNECTION_URL,
    process.env.MONGO_CONNECTION_STRING,
    process.env.MONGODB_CONNECTION_STRING,
    process.env.MONGO_DB_URL,
    process.env.MONGO_DB_URI,
    process.env.DB_URL,
    process.env.DB_URI,
    process.env.RAILWAY_MONGO_URL,
    process.env.RAILWAY_MONGODB_URL,
    process.env.RAILWAY_DB_URL,
  ];

  const dynamicVars: string[] = [];
  // Dynamic fallback scan across ALL environment variables for MongoDB URIs or DB host vars
  for (const [key, val] of Object.entries(process.env)) {
    const cleaned = cleanEnvString(val);
    if (!cleaned) continue;
    const isExplicitMongoScheme = /^mongodb(\+srv)?:\/\//i.test(cleaned);
    const isDbKey = /mongo|database|^db_|_db_|private_url/i.test(key);
    if (
      isExplicitMongoScheme ||
      cleaned.includes(".railway.internal") ||
      cleaned.includes("rlwy.net") ||
      (isDbKey && (cleaned.includes("@") || /:\d+(?:\/|$|\?)/.test(cleaned)))
    ) {
      dynamicVars.push(cleaned);
    }
  }

  const normalizeAndBuild = (raw: string | undefined): string => {
    const normalized = normalizeMongoUri(raw);
    if (
      normalized &&
      (normalized.startsWith("mongodb://") || normalized.startsWith("mongodb+srv://"))
    ) {
      return buildMongoConnectionUri(normalized);
    }
    return "";
  };

  const rawCandidates = insideRailway
    ? [...dbPrivateVars, ...otherPrivateVars, ...standardVars, ...externalFallbackVars, ...dynamicVars]
    : [...dbPrivateVars, ...externalFallbackVars, ...standardVars, ...otherPrivateVars, ...dynamicVars];

  const validUris: string[] = [];
  const seen = new Set<string>();

  const pushBuiltUri = (uri: string) => {
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      validUris.push(uri);
    }
  };

  for (const raw of rawCandidates) {
    pushBuiltUri(normalizeAndBuild(raw));
  }

  // Also support individual Railway / MongoDB component variables
  const explicitHost = cleanEnvString(
    process.env.MONGO_PRIVATE_HOST ||
      process.env.MONGOPRIVATEHOST ||
      process.env.MONGOHOST ||
      process.env.MONGO_HOST ||
      process.env.MONGODB_HOST ||
      process.env.DB_PRIVATE_HOST ||
      process.env.DB_HOST
  );
  const port =
    cleanEnvString(
      process.env.MONGOPORT ||
        process.env.MONGO_PORT ||
        process.env.MONGODB_PORT ||
        process.env.DB_PORT
    ) || "27017";
  const envUser = cleanEnvString(
    process.env.MONGOUSER ||
      process.env.MONGO_USER ||
      process.env.MONGO_USERNAME ||
      process.env.MONGODB_USER ||
      process.env.MONGODB_USERNAME ||
      process.env.MONGO_INITDB_ROOT_USERNAME ||
      process.env.DB_USER ||
      process.env.DB_USERNAME
  );
  const envPassword = cleanEnvString(
    process.env.MONGOPASSWORD ||
      process.env.MONGO_PASSWORD ||
      process.env.MONGO_PASS ||
      process.env.MONGOPASS ||
      process.env.MONGODB_PASSWORD ||
      process.env.MONGO_INITDB_ROOT_PASSWORD ||
      process.env.DB_PASSWORD ||
      process.env.DB_PASS
  );
  const dbName =
    cleanEnvString(
      process.env.MONGODATABASE ||
        process.env.MONGO_DATABASE ||
        process.env.MONGODB_DB_NAME ||
        process.env.MONGO_DB_NAME ||
        process.env.MONGODB_DATABASE ||
        process.env.DB_NAME ||
        process.env.DB_DATABASE
    ) || "";

  // Discover fallback credentials from component vars or any credentialed MongoDB URI in env
  let fallbackCreds: { user: string; password: string } | null =
    envUser && envPassword ? { user: envUser, password: envPassword } : null;
  if (!fallbackCreds) {
    for (const uri of validUris) {
      const extracted = extractMongoCredentials(uri);
      if (extracted) {
        fallbackCreds = extracted;
        break;
      }
    }
  }

  if (explicitHost) {
    pushBuiltUri(
      buildComponentMongoUri(
        explicitHost,
        port,
        fallbackCreds?.user || envUser,
        fallbackCreds?.password || envPassword,
        dbName
      )
    );
  } else if (insideRailway && fallbackCreds) {
    pushBuiltUri(
      buildComponentMongoUri(
        "mongodb.railway.internal",
        port,
        fallbackCreds.user,
        fallbackCreds.password,
        dbName
      )
    );
    pushBuiltUri(
      buildComponentMongoUri(
        "mongo.railway.internal",
        port,
        fallbackCreds.user,
        fallbackCreds.password,
        dbName
      )
    );
  }

  // Enrich any credential-less candidate (e.g., host-only DB_PRIVATE_URL) when credentials exist
  const enrichedUris: string[] = [];
  const enrichedSeen = new Set<string>();
  const pushEnriched = (uri: string) => {
    if (uri && !enrichedSeen.has(uri)) {
      enrichedSeen.add(uri);
      enrichedUris.push(uri);
    }
  };
  for (const uri of validUris) {
    if (!hasMongoCredentials(uri) && fallbackCreds) {
      pushEnriched(injectMongoCredentials(uri, fallbackCreds.user, fallbackCreds.password));
    }
    pushEnriched(uri);
  }

  // Always prefer credentialed URIs ahead of credential-less URIs within the same tier
  const sortCredentialedFirst = (list: string[]): string[] => {
    const withCreds = list.filter((u) => hasMongoCredentials(u));
    const withoutCreds = list.filter((u) => !hasMongoCredentials(u));
    return [...withCreds, ...withoutCreds];
  };

  // Inside Railway: prioritize DB_PRIVATE_URL first (with its credential-enriched variant if needed),
  // then internal .railway.internal hosts, then private/neutral hosts, then public fallback URLs last.
  if (insideRailway) {
    const explicitPrimarySet = new Set<string>();
    for (const v of dbPrivateVars) {
      const built = normalizeAndBuild(v);
      if (!built) continue;
      if (!hasMongoCredentials(built) && fallbackCreds) {
        explicitPrimarySet.add(
          injectMongoCredentials(built, fallbackCreds.user, fallbackCreds.password)
        );
      }
      explicitPrimarySet.add(built);
    }

    const primaryUris = sortCredentialedFirst(
      enrichedUris.filter((u) => explicitPrimarySet.has(u))
    );
    const remainingUris = enrichedUris.filter((u) => !explicitPrimarySet.has(u));
    const internalUris = sortCredentialedFirst(
      remainingUris.filter((u) => isInternalRailwayHost(extractMongoHostname(u)))
    );
    const neutralUris = sortCredentialedFirst(
      remainingUris.filter((u) => {
        const h = extractMongoHostname(u);
        return !isInternalRailwayHost(h) && !isPublicRailwayProxyHost(h);
      })
    );
    const publicUris = sortCredentialedFirst(
      remainingUris.filter((u) => isPublicRailwayProxyHost(extractMongoHostname(u)))
    );

    return sortCredentialedFirst([
      ...primaryUris.filter((u) => hasMongoCredentials(u)),
      ...internalUris.filter((u) => hasMongoCredentials(u)),
      ...neutralUris.filter((u) => hasMongoCredentials(u)),
      ...publicUris.filter((u) => hasMongoCredentials(u)),
      ...primaryUris.filter((u) => !hasMongoCredentials(u)),
      ...internalUris.filter((u) => !hasMongoCredentials(u)),
      ...neutralUris.filter((u) => !hasMongoCredentials(u)),
      ...publicUris.filter((u) => !hasMongoCredentials(u)),
    ]);
  }

  // Outside Railway (local / Google AI Studio preview):
  // Check non-internal DB_PRIVATE_URL first if explicitly set, otherwise prioritize MONGO_PUBLIC_URL
  // (then DATABASE_URL / other external URLs); keep unreachable .railway.internal hosts last.
  const nonInternal = sortCredentialedFirst(
    enrichedUris.filter((u) => !isInternalRailwayHost(extractMongoHostname(u)))
  );
  const internalOnly = sortCredentialedFirst(
    enrichedUris.filter((u) => isInternalRailwayHost(extractMongoHostname(u)))
  );
  return [...nonInternal, ...internalOnly];
}

export function getMongoUri(): string {
  return getMongoUriCandidates()[0] || "";
}

export function isMongoRailway(): boolean {
  const uri = (activeUri || getMongoUri()).toLowerCase();
  return Boolean(
    isInsideRailwayRuntime() ||
      Boolean(cleanEnvString(process.env.DB_PRIVATE_URL)) ||
      uri.includes(".railway.internal") ||
      uri.includes("rlwy.net")
  );
}

export function formatSanitizedMongoUri(uri: string): string {
  if (!uri) return "MongoDB URL not configured";
  const dbName = resolveDatabaseName(uri);
  const hostMatch = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@]+@)?([^/?]+)/i);
  const host = hostMatch?.[1] || "mongodb";
  const safeHost = host.split(",")[0];
  return `mongodb://${safeHost}/${dbName}`;
}

export function getSanitizedMongoTarget(): string {
  return formatSanitizedMongoUri(activeUri || getMongoUri());
}

export const MONGO_COLLECTION_SCHEMAS: Record<string, any> = {
  users: {
    bsonType: "object",
    required: ["id", "username", "passwordHash"],
    properties: {
      id: { bsonType: "string", description: "Unique user identifier" },
      username: { bsonType: "string", description: "Unique lowercase username" },
      passwordHash: { bsonType: "string", description: "Bcrypt password hash" },
      displayName: { bsonType: "string", description: "Public trader display name" },
      referralCode: { bsonType: ["string", "null"], description: "Optional referral code" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Account creation unix timestamp" },
    },
  },
  portfolios: {
    bsonType: "object",
    required: ["userId"],
    properties: {
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      usdtBalance: { bsonType: ["number", "double", "int", "long"], description: "Futures USDT margin balance" },
      fundingUsdt: { bsonType: ["number", "double", "int", "long"], description: "Funding account balance" },
      copyUsdt: { bsonType: ["number", "double", "int", "long"], description: "Copy trading account balance" },
      earnUsdt: { bsonType: ["number", "double", "int", "long"], description: "Earn account balance" },
      updatedAt: { bsonType: ["number", "long", "double"], description: "Last portfolio update unix timestamp" },
    },
  },
  spot_balances: {
    bsonType: "object",
    required: ["id", "userId", "asset"],
    properties: {
      id: { bsonType: "string", description: "Unique spot balance record ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      asset: { bsonType: "string", description: "Asset ticker (e.g. USDT, BTC, ETH, SOL)" },
      amount: { bsonType: ["number", "double", "int", "long"], description: "Current wallet balance" },
      updatedAt: { bsonType: ["number", "long", "double"], description: "Last balance change unix timestamp" },
    },
  },
  positions: {
    bsonType: "object",
    required: ["id", "userId", "symbol", "side", "entryPrice", "size", "leverage", "margin", "liquidationPrice"],
    properties: {
      id: { bsonType: "string", description: "Unique position ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      symbol: { bsonType: "string", description: "Market trading pair symbol" },
      side: { enum: ["long", "short"], description: "Position direction" },
      entryPrice: { bsonType: ["number", "double", "int", "long"], description: "Average entry execution price" },
      size: { bsonType: ["number", "double", "int", "long"], description: "Position contract quantity" },
      leverage: { bsonType: ["number", "double", "int", "long"], description: "Applied leverage multiplier" },
      margin: { bsonType: ["number", "double", "int", "long"], description: "Allocated initial margin in USDT" },
      marginType: { enum: ["cross", "isolated"], description: "Margin mode" },
      stopLoss: { bsonType: ["number", "double", "int", "long", "null"], description: "Optional SL price" },
      takeProfit: { bsonType: ["number", "double", "int", "long", "null"], description: "Optional TP price" },
      liquidationPrice: { bsonType: ["number", "double", "int", "long"], description: "Calculated liquidation trigger price" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Position opened timestamp" },
    },
  },
  orders: {
    bsonType: "object",
    required: ["id", "userId", "symbol", "side", "type", "mode", "price", "size", "status"],
    properties: {
      id: { bsonType: "string", description: "Unique order ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      symbol: { bsonType: "string", description: "Trading pair symbol" },
      side: { bsonType: "string", description: "Order side (buy/sell/long/short)" },
      type: { bsonType: "string", description: "Order type (market/limit/stop_limit)" },
      mode: { enum: ["spot", "futures"], description: "Account execution module" },
      marginType: { enum: ["cross", "isolated"], description: "Futures margin mode" },
      leverage: { bsonType: ["number", "double", "int", "long"], description: "Futures leverage multiplier" },
      price: { bsonType: ["number", "double", "int", "long"], description: "Limit price or execution price" },
      size: { bsonType: ["number", "double", "int", "long"], description: "Order base quantity" },
      filled: { bsonType: ["number", "double", "int", "long"], description: "Cumulative filled size" },
      takeProfit: { bsonType: ["number", "double", "int", "long", "null"], description: "Optional take profit trigger" },
      stopLoss: { bsonType: ["number", "double", "int", "long", "null"], description: "Optional stop loss trigger" },
      status: { enum: ["open", "filled", "cancelled"], description: "Order lifecycle state" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Order placement unix timestamp" },
    },
  },
  order_history: {
    bsonType: "object",
    required: ["id", "userId", "symbol", "side", "type", "price", "size", "realizedPnl", "status", "timestamp"],
    properties: {
      id: { bsonType: "string", description: "Unique execution history ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      symbol: { bsonType: "string", description: "Trading pair symbol" },
      side: { bsonType: "string", description: "Executed side" },
      type: { bsonType: "string", description: "Execution order type" },
      mode: { bsonType: "string", description: "Spot or Futures" },
      leverage: { bsonType: ["number", "double", "int", "long"], description: "Leverage multiplier" },
      price: { bsonType: ["number", "double", "int", "long"], description: "Filled execution price" },
      size: { bsonType: ["number", "double", "int", "long"], description: "Filled contract quantity" },
      realizedPnl: { bsonType: ["number", "double", "int", "long"], description: "Realized PnL from close/trade" },
      status: { bsonType: "string", description: "Final order status" },
      timestamp: { bsonType: ["number", "long", "double"], description: "Execution timestamp" },
    },
  },
  transfers: {
    bsonType: "object",
    required: ["id", "userId", "asset", "amount", "fromAccount", "toAccount", "timestamp"],
    properties: {
      id: { bsonType: "string", description: "Unique internal transfer ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      asset: { bsonType: "string", description: "Transferred asset currency (e.g. USDT)" },
      amount: { bsonType: ["number", "double", "int", "long"], description: "Transfer quantity" },
      fromAccount: { bsonType: "string", description: "Source wallet module (spot/futures/funding)" },
      toAccount: { bsonType: "string", description: "Destination wallet module (spot/futures/funding)" },
      timestamp: { bsonType: ["number", "long", "double"], description: "Transfer timestamp" },
    },
  },
  notifications: {
    bsonType: "object",
    required: ["id", "userId", "type", "category", "title", "message", "isRead", "createdAt"],
    properties: {
      id: { bsonType: "string", description: "Unique notification ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      type: { enum: ["info", "success", "warning", "error"], description: "Notification severity" },
      category: { bsonType: "string", description: "Category (trade, order, liquidation, system)" },
      title: { bsonType: "string", description: "Header title" },
      message: { bsonType: "string", description: "Body message" },
      isRead: { bsonType: "boolean", description: "Read indicator" },
      link: { bsonType: ["string", "null"], description: "Optional navigation target" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Notification timestamp" },
    },
  },
  user_sessions: {
    bsonType: "object",
    required: ["id", "userId", "token", "createdAt", "lastActiveAt", "expiresAt"],
    properties: {
      id: { bsonType: "string", description: "Unique session ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      token: { bsonType: "string", description: "Auth bearer token" },
      userAgent: { bsonType: "string", description: "Client device / browser user-agent" },
      ipAddress: { bsonType: "string", description: "Client IP" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Session created timestamp" },
      lastActiveAt: { bsonType: ["number", "long", "double"], description: "Last request timestamp" },
      expiresAt: { bsonType: ["number", "long", "double"], description: "Session expiry timestamp" },
    },
  },
  price_alerts: {
    bsonType: "object",
    required: ["id", "userId", "symbol", "targetPrice", "condition", "active", "triggered", "createdAt"],
    properties: {
      id: { bsonType: "string", description: "Unique price alert ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      symbol: { bsonType: "string", description: "Target pair symbol" },
      targetPrice: { bsonType: ["number", "double", "int", "long"], description: "Threshold price" },
      condition: { enum: ["above", "below"], description: "Trigger direction" },
      active: { bsonType: "boolean", description: "Active state" },
      triggered: { bsonType: "boolean", description: "Triggered state" },
      createdAt: { bsonType: ["number", "long", "double"], description: "Alert created timestamp" },
    },
  },
  user_preferences: {
    bsonType: "object",
    required: ["userId", "favorites", "theme", "soundEnabled", "chartTimeframe", "activeSymbol", "updatedAt"],
    properties: {
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      favorites: { bsonType: "array", items: { bsonType: "string" }, description: "Favorite symbols list" },
      theme: { enum: ["dark", "light"], description: "Interface theme preference" },
      soundEnabled: { bsonType: "boolean", description: "Sound effects setting" },
      chartTimeframe: { bsonType: "string", description: "Default chart timeframe" },
      activeSymbol: { bsonType: "string", description: "Last active trading pair" },
      favTimeframes: { bsonType: "array", items: { bsonType: "string" }, description: "Favorite chart timeframes" },
      chartDrawings: { bsonType: "object", description: "Per-symbol chart drawing annotations" },
      updatedAt: { bsonType: ["number", "long", "double"], description: "Preferences update timestamp" },
    },
  },
  portfolio_snapshots: {
    bsonType: "object",
    required: ["id", "userId", "date", "balance", "updatedAt"],
    properties: {
      id: { bsonType: "string", description: "Unique daily snapshot ID" },
      userId: { bsonType: "string", description: "Foreign key to users.id" },
      date: { bsonType: "string", description: "UTC calendar date (YYYY-MM-DD)" },
      balance: { bsonType: ["number", "double", "int", "long"], description: "Total portfolio equity in USD" },
      spotValue: { bsonType: ["number", "double", "int", "long"], description: "Spot holdings USD valuation" },
      futuresValue: { bsonType: ["number", "double", "int", "long"], description: "Futures equity USD valuation" },
      earnValue: { bsonType: ["number", "double", "int", "long"], description: "Earn balance USD valuation" },
      fundingValue: { bsonType: ["number", "double", "int", "long"], description: "Funding balance USD valuation" },
      updatedAt: { bsonType: ["number", "long", "double"], description: "Last snapshot update timestamp" },
    },
  },
  system_metadata: {
    bsonType: "object",
    required: ["key", "version", "engine", "collections", "initializedAt"],
    properties: {
      key: { bsonType: "string", description: "Metadata configuration key" },
      version: { bsonType: "string", description: "Database schema version" },
      engine: { bsonType: "string", description: "Database engine identifier" },
      collections: { bsonType: "array", items: { bsonType: "string" }, description: "Registered collection names" },
      deployedOn: { bsonType: "string", description: "Host platform (e.g. railway)" },
      initializedAt: { bsonType: ["number", "long", "double"], description: "Creation timestamp" },
      updatedAt: { bsonType: ["number", "long", "double"], description: "Last modification timestamp" },
    },
  },
};

function buildMongoClientOptions(uri: string): MongoClientOptions {
  const isSrv = uri.startsWith("mongodb+srv://");
  const isMultiHost =
    !isSrv && uri.split("@")[1]?.split("/")[0]?.includes(",");

  const options: MongoClientOptions = {
    serverSelectionTimeoutMS: 6500,
    connectTimeoutMS: 6500,
    socketTimeoutMS: 20000,
    maxIdleTimeMS: 45000,
    heartbeatFrequencyMS: 10000,
    autoSelectFamily: true,
    autoSelectFamilyAttemptTimeout: 1000,
    maxPoolSize: 20,
    minPoolSize: 0,
    retryReads: true,
    retryWrites: true,
  };

  // Default authSource to "admin" if credentials exist in URI and authSource query is omitted
  if (uri.includes("@") && !uri.toLowerCase().includes("authsource=")) {
    options.authSource = "admin";
  }

  // For single-node standalone containers (standard on Railway), directConnection avoids stalled replica-set discovery
  if (
    !isSrv &&
    !isMultiHost &&
    !uri.toLowerCase().includes("directconnection=") &&
    !uri.toLowerCase().includes("replicaset=")
  ) {
    options.directConnection = true;
  }

  return options;
}

const DB_IDLE_VERIFY_THRESHOLD_MS = 12_000;

let client: MongoClient | null = null;
let database: Db | null = null;
let collectionsCache: MongoCollections | null = null;
let initPromise: Promise<void> | null = null;
let lastInitError: string | null = null;
let activeUri: string | null = null;
let lastDbActivityAt = 0;

function isTransientMongoError(err: any): boolean {
  if (!err) return false;
  const name = String(err.name || "");
  const code = String(err.code || "").toUpperCase();
  const msg = String(err.message || "").toLowerCase();
  return (
    name.includes("MongoNetworkError") ||
    name.includes("MongoNetworkTimeoutError") ||
    name.includes("MongoServerSelectionError") ||
    name.includes("MongoTimeoutError") ||
    name.includes("MongoNotConnectedError") ||
    name.includes("MongoTopologyClosedError") ||
    name.includes("MongoPoolClearedError") ||
    name.includes("MongoPoolClosedError") ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "EPIPE" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "EHOSTUNREACH" ||
    code === "ENETUNREACH" ||
    msg.includes("econnreset") ||
    msg.includes("econnrefused") ||
    msg.includes("epipe") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("socket hang up") ||
    msg.includes("connection closed") ||
    msg.includes("pool closed") ||
    msg.includes("pool was cleared") ||
    msg.includes("topology was destroyed") ||
    msg.includes("topology is closed") ||
    msg.includes("client must be connected") ||
    msg.includes("timed out")
  );
}

export function getLastDbError(): string | null {
  return lastInitError;
}

export function isDatabaseConnected(): boolean {
  return Boolean(database && collectionsCache);
}

export function getDb(): Db {
  if (!database) {
    throw new DbUnavailableError(
      lastInitError || "MongoDB database connection is not active yet."
    );
  }
  return database;
}

export function getCollections(): MongoCollections {
  if (!collectionsCache) {
    throw new DbUnavailableError(
      lastInitError || "MongoDB database connection is not active yet."
    );
  }
  return collectionsCache;
}

async function safeCreateIndex(
  col: Collection<any>,
  spec: any,
  options: any = {}
) {
  try {
    await col.createIndex(spec, options);
  } catch (err: any) {
    if (isMongoAuthError(err)) throw err;
    if (err?.codeName !== "IndexOptionsConflict" && err?.code !== 85) {
      console.warn(
        `[MongoDB] Index notice on ${col.collectionName}:`,
        err?.message || err
      );
    }
  }
}

async function safeUpsert(col: Collection<any>, filter: any, doc: any) {
  try {
    await col.updateOne(filter, { $setOnInsert: doc }, { upsert: true });
  } catch (err: any) {
    if (isMongoAuthError(err)) throw err;
    if (err?.code !== 11000) {
      console.warn(
        `[MongoDB] Seed warning on ${col.collectionName}:`,
        err?.message || err
      );
    }
  }
}

async function normalizeCollectionSymbols<T extends { symbol: string }>(
  col: Collection<T>
) {
  try {
    const legacyDocs = await col
      .find({ symbol: { $regex: /^[A-Z0-9]+USDT$/i } } as any)
      .project({ _id: 1, symbol: 1 })
      .toArray();

    for (const doc of legacyDocs) {
      const sym = String(doc.symbol || "").trim().toUpperCase();
      if (!sym.includes("/") && sym.endsWith("USDT") && sym.length > 4) {
        await col.updateOne(
          { _id: doc._id } as any,
          { $set: { symbol: `${sym.slice(0, -4)}/USDT` } } as any
        );
      }
    }
  } catch (err) {
    if (isMongoAuthError(err)) throw err;
    console.warn(`[MongoDB] Symbol normalize notice:`, err);
  }
}

async function normalizeLegacyPairSymbols(cols: MongoCollections) {
  await Promise.all([
    normalizeCollectionSymbols(cols.positions),
    normalizeCollectionSymbols(cols.orders),
    normalizeCollectionSymbols(cols.orderHistory),
    normalizeCollectionSymbols(cols.priceAlerts),
  ]);
}

export async function ensureCollectionsAndSchemas(db: Db): Promise<string[]> {
  let existingNames = new Set<string>();
  try {
    const existingList = await db.listCollections().toArray();
    existingNames = new Set(existingList.map((c) => c.name));
  } catch (err: any) {
    if (isMongoAuthError(err)) throw err;
    console.warn(`[MongoDB] listCollections notice (skipping collection discovery):`, err?.message || err);
  }
  const createdOrVerified: string[] = [];

  for (const [colName, schema] of Object.entries(MONGO_COLLECTION_SCHEMAS)) {
    try {
      if (!existingNames.has(colName)) {
        await db.createCollection(colName, {
          validator: { $jsonSchema: schema },
          validationAction: "warn",
        });
        console.log(`[MongoDB] Auto-created collection "${colName}" with JSON schema validator.`);
      } else {
        await db.command({
          collMod: colName,
          validator: { $jsonSchema: schema },
          validationAction: "warn",
        }).catch((collModErr: any) => {
          if (isMongoAuthError(collModErr)) throw collModErr;
          // collMod notice ignored if user lacks administrative privileges
        });
      }
      createdOrVerified.push(colName);
    } catch (colErr: any) {
      if (isMongoAuthError(colErr)) throw colErr;
      console.warn(`[MongoDB] Collection setup notice for "${colName}":`, colErr?.message || colErr);
      createdOrVerified.push(colName);
    }
  }

  // Record schema initialization status in system_metadata collection
  try {
    const metaCol = db.collection<SystemMetadataDoc>("system_metadata");
    const now = Date.now();
    await metaCol.updateOne(
      { key: "schema_version" },
      {
        $set: {
          version: "1.0.0",
          engine: "mongodb",
          collections: Object.keys(MONGO_COLLECTION_SCHEMAS),
          deployedOn: isMongoRailway() ? "railway" : "internal",
          updatedAt: now,
        },
        $setOnInsert: {
          key: "schema_version",
          initializedAt: now,
        },
      },
      { upsert: true }
    );
  } catch (metaErr) {
    if (isMongoAuthError(metaErr)) throw metaErr;
    console.warn("[MongoDB] Metadata record notice:", metaErr);
  }

  return createdOrVerified;
}

async function verifyAuthenticatedDatabaseAccess(db: Db): Promise<void> {
  await db.command({ ping: 1 });
  // NOTE: MongoDB allows `{ ping: 1 }` without authentication even when auth is enforced.
  // Execute a real read operation so unauthenticated connections fail immediately with code 13 (Unauthorized).
  await db.collection("system_metadata").findOne({}, { projection: { _id: 1 } });
}

export async function initDatabase(): Promise<void> {
  // If already connected, verify authenticated access
  if (collectionsCache && database && client) {
    try {
      await verifyAuthenticatedDatabaseAccess(database);
      return;
    } catch {
      // Re-establish connection below
      collectionsCache = null;
      database = null;
    }
  }

  // Coalesce concurrent connection attempts into single promise
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const candidates = getMongoUriCandidates();
    const insideRailway = isInsideRailwayRuntime();
    if (candidates.length === 0) {
      const unexpanded = findUnexpandedRailwayMongoTemplates();
      const diag = getMongoEnvDiagnostics();
      const detectedSummary =
        diag.detectedKeys.length > 0
          ? diag.detectedKeys.map((k) => `${k.key}(${k.state})`).join(", ")
          : "none";

      let msg: string;
      if (unexpanded.length > 0) {
        msg = `MongoDB environment variable (${unexpanded.join(", ")}) contains an unexpanded Railway template placeholder. Link it to your MongoDB service variable (e.g. \${{MongoDB.MONGO_PRIVATE_URL}}) and redeploy.`;
      } else if (insideRailway) {
        const svcLabel = diag.railwayService ? ` "${diag.railwayService}"` : "";
        msg = `MongoDB connection URI is not configured in Railway service${svcLabel} environment variables (detected DB keys: ${detectedSummary}). Add DB_PRIVATE_URL = \${{MongoDB.MONGO_PRIVATE_URL}} in this Railway service's Variables tab and redeploy.`;
      } else {
        msg = `MongoDB connection URI is not configured in environment variables (detected DB keys: ${detectedSummary}). Set MONGO_PUBLIC_URL or DATABASE_URL.`;
      }
      lastInitError = msg;
      throw new DbUnavailableError(msg);
    }

    let mongoClient: MongoClient | null = null;
    let connectedDbName = "";
    const candidateFailures: string[] = [];

    try {
      let lastErr: any = null;

      for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
        const candidateUri = candidates[cIdx];
        const hasMoreCandidates = cIdx < candidates.length - 1;
        const hostname = extractMongoHostname(candidateUri);
        const isInternal = isInternalRailwayHost(hostname);
        const sanitizedTarget = formatSanitizedMongoUri(candidateUri);
        connectedDbName = resolveDatabaseName(candidateUri);
        let internalDnsResolvable = true;

        // Pre-check DNS for Railway private hostnames before opening MongoClient sockets
        if (isInternal) {
          if (!insideRailway) {
            internalDnsResolvable = await canResolveHostnameDns(hostname);
            if (!internalDnsResolvable) {
              lastErr = new DbUnavailableError(
                `Railway internal host (${hostname}) is only reachable inside Railway. Set MONGO_PUBLIC_URL (or DATABASE_URL) to connect from external previews`
              );
              continue;
            }
          } else {
            internalDnsResolvable = false;
            const maxDnsAttempts = hasMoreCandidates ? 2 : 3;
            for (let dnsAttempt = 1; dnsAttempt <= maxDnsAttempts; dnsAttempt++) {
              internalDnsResolvable = await canResolveHostnameDns(hostname);
              if (internalDnsResolvable) break;
              if (dnsAttempt < maxDnsAttempts) {
                console.log(
                  `[MongoDB] Waiting for Railway internal DNS (${hostname}, attempt ${dnsAttempt}/${maxDnsAttempts})...`
                );
                await new Promise((r) => setTimeout(r, 800));
              }
            }
            if (!internalDnsResolvable) {
              console.log(
                `[MongoDB] Railway internal DNS for ${hostname} did not resolve yet; ${
                  hasMoreCandidates
                    ? "running quick connect check before trying next URI candidate..."
                    : "attempting direct connect..."
                }`
              );
            }
          }
        }

        console.log(`[MongoDB] Connecting to ${sanitizedTarget}...`);
        const clientOptions = buildMongoClientOptions(candidateUri);
        if (isInternal && !internalDnsResolvable && hasMoreCandidates) {
          clientOptions.serverSelectionTimeoutMS = 2500;
          clientOptions.connectTimeoutMS = 2500;
        } else if (isInternal) {
          clientOptions.serverSelectionTimeoutMS = 8000;
          clientOptions.connectTimeoutMS = 8000;
        }

        const maxAttempts = hasMoreCandidates ? 2 : 2;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const attemptStart = Date.now();
          mongoClient = new MongoClient(candidateUri, clientOptions);
          try {
            await mongoClient.connect();
            // Verify authenticated command execution (ping alone passes without auth in MongoDB)
            await verifyAuthenticatedDatabaseAccess(mongoClient.db(connectedDbName));
            activeUri = candidateUri;
            lastErr = null;
            break;
          } catch (connErr: any) {
            lastErr = connErr;
            const elapsedMs = Date.now() - attemptStart;
            try {
              await mongoClient.close();
            } catch {
              // Ignore close error
            }
            mongoClient = null;
            const rawErrMsg = String(connErr?.message || "Connection failed");

            if (isMongoAuthError(connErr)) {
              const credsPresent = hasMongoCredentials(candidateUri);
              const authDetail = credsPresent
                ? `MongoDB rejected credentials for ${sanitizedTarget}. Check DB_PRIVATE_URL / MONGO_PRIVATE_URL / MONGO_URL credentials.`
                : `MongoDB at ${sanitizedTarget} requires authentication, but the connection URI has no credentials. Set DB_PRIVATE_URL to the full credentialed URI (e.g. \${{MongoDB.MONGO_PRIVATE_URL}}).`;
              console.warn(
                `[MongoDB] Auth failed for ${sanitizedTarget}${
                  hasMoreCandidates ? "; trying next candidate..." : ""
                }`
              );
              candidateFailures.push(`${sanitizedTarget} (auth error)`);
              lastErr = new DbUnavailableError(authDetail);
              break;
            }

            // MongoServerSelectionError already retried heartbeats across the serverSelectionTimeoutMS window;
            // only perform an outer retry on fast single-socket interruptions (< 3000ms).
            const alreadyRetriedWindow =
              String(connErr?.name || "").includes("MongoServerSelectionError") &&
              elapsedMs >= 3000;

            if (attempt < maxAttempts && !alreadyRetriedWindow && isTransientMongoError(connErr)) {
              const delayMs = hasMoreCandidates ? 400 : 800;
              console.log(
                `[MongoDB] Handshake interrupted on ${sanitizedTarget}; retrying (${attempt}/${maxAttempts}) in ${delayMs}ms...`
              );
              await new Promise((r) => setTimeout(r, delayMs));
              continue;
            }

            candidateFailures.push(`${sanitizedTarget} -> ${rawErrMsg}`);
            if (hasMoreCandidates) {
              console.log(
                `[MongoDB] ${sanitizedTarget} unreachable (${rawErrMsg}); trying next URI candidate...`
              );
            }
            break;
          }
        }

        if (mongoClient) {
          break;
        }
      }

      if (!mongoClient) {
        if (lastErr instanceof DbUnavailableError) {
          throw lastErr;
        }
        const rawLastMsg = String(lastErr?.message || "Failed to establish MongoDB connection");
        const lowerLast = rawLastMsg.toLowerCase();
        const diag = getMongoEnvDiagnostics();
        const detectedSummary =
          diag.detectedKeys.length > 0
            ? diag.detectedKeys.map((k) => `${k.key}(${k.state})`).join(", ")
            : "none";

        if (insideRailway && lowerLast.includes("econnrefused")) {
          const targetsDesc =
            candidateFailures.length > 0 ? candidateFailures.join("; ") : rawLastMsg;
          throw new DbUnavailableError(
            `${rawLastMsg} | Targets tried: ${targetsDesc} | Env keys: ${detectedSummary}. On Railway, verify DB_PRIVATE_URL references \${{MongoDB.MONGO_PRIVATE_URL}} (not this web service's own domain), ensure Serverless/App Sleeping is disabled on the MongoDB service, or set MONGO_PUBLIC_URL = \${{MongoDB.MONGO_PUBLIC_URL}} as fallback`
          );
        }

        if (
          (lowerLast.includes("econnreset") ||
            (lowerLast.includes("connection") && lowerLast.includes("closed"))) &&
          (insideRailway || candidates.some((u) => isPublicRailwayProxyHost(extractMongoHostname(u))))
        ) {
          const targetsDesc =
            candidateFailures.length > 0 ? candidateFailures.join("; ") : rawLastMsg;
          throw new DbUnavailableError(
            `${rawLastMsg} | Targets tried: ${targetsDesc}. Railway's MongoDB endpoint reset the TCP connection — verify the MongoDB service on Railway is running with App Sleeping disabled and confirm DB_PRIVATE_URL / MONGO_PUBLIC_URL points to the active instance`
          );
        }

        throw new DbUnavailableError(rawLastMsg);
      }

      const dbName = connectedDbName;
      const db = mongoClient.db(dbName);

      // Auto-create collections and JSON schema validators on database
      await ensureCollectionsAndSchemas(db);

      const cols: MongoCollections = {
        users: db.collection<UserDoc>("users"),
        portfolios: db.collection<PortfolioDoc>("portfolios"),
        spotBalances: db.collection<SpotBalanceDoc>("spot_balances"),
        positions: db.collection<PositionDoc>("positions"),
        orders: db.collection<OrderDoc>("orders"),
        orderHistory: db.collection<OrderHistoryDoc>("order_history"),
        transfers: db.collection<TransferDoc>("transfers"),
        notifications: db.collection<NotificationDoc>("notifications"),
        userSessions: db.collection<UserSessionDoc>("user_sessions"),
        priceAlerts: db.collection<PriceAlertDoc>("price_alerts"),
        userPreferences: db.collection<UserPreferencesDoc>("user_preferences"),
        portfolioSnapshots: db.collection<PortfolioSnapshotDoc>("portfolio_snapshots"),
        systemMetadata: db.collection<SystemMetadataDoc>("system_metadata"),
      };

      // Safely ensure indexes
      await Promise.all([
        safeCreateIndex(cols.users, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.users, { username: 1 }, { unique: true }),
        safeCreateIndex(cols.portfolios, { userId: 1 }, { unique: true }),
        safeCreateIndex(
          cols.spotBalances,
          { userId: 1, asset: 1 },
          { unique: true }
        ),
        safeCreateIndex(cols.spotBalances, { userId: 1 }),
        safeCreateIndex(cols.positions, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.positions, { userId: 1, createdAt: -1 }),
        safeCreateIndex(cols.orders, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.orders, { userId: 1, createdAt: -1 }),
        safeCreateIndex(cols.orderHistory, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.orderHistory, { userId: 1, timestamp: -1 }),
        safeCreateIndex(cols.transfers, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.transfers, { userId: 1, timestamp: -1 }),
        safeCreateIndex(cols.notifications, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.notifications, { userId: 1, createdAt: -1 }),
        safeCreateIndex(cols.userSessions, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.userSessions, { token: 1 }, { unique: true }),
        safeCreateIndex(cols.userSessions, { userId: 1, lastActiveAt: -1 }),
        safeCreateIndex(cols.priceAlerts, { id: 1 }, { unique: true }),
        safeCreateIndex(cols.priceAlerts, { userId: 1, createdAt: -1 }),
        safeCreateIndex(cols.userPreferences, { userId: 1 }, { unique: true }),
        safeCreateIndex(cols.portfolioSnapshots, { userId: 1, date: 1 }, { unique: true }),
        safeCreateIndex(cols.portfolioSnapshots, { userId: 1, updatedAt: -1 }),
        safeCreateIndex(cols.systemMetadata, { key: 1 }, { unique: true }),
      ]);

      await normalizeLegacyPairSymbols(cols);

      // Clean expired sessions
      try {
        await cols.userSessions.deleteMany({ expiresAt: { $lte: Date.now() } });
      } catch (sessErr) {
        if (isMongoAuthError(sessErr)) throw sessErr;
        console.warn("[MongoDB] Session cleanup notice:", sessErr);
      }

      // Ensure existing users have a Spot USDT balance document
      try {
        const allUsers = await cols.users.find({}).project({ id: 1 }).toArray();
        const migrationNow = Date.now();
        for (const u of allUsers) {
          const uid = String(u.id);
          await safeUpsert(
            cols.spotBalances,
            { userId: uid, asset: "USDT" },
            {
              id: `sb_usdt_${uid}`,
              userId: uid,
              asset: "USDT",
              amount: 10.0,
              updatedAt: migrationNow,
            }
          );
        }
      } catch (usdtErr) {
        if (isMongoAuthError(usdtErr)) throw usdtErr;
        console.warn("[MongoDB] Spot USDT sync notice:", usdtErr);
      }

      mongoClient.on("close", () => {
        if (client === mongoClient) {
          console.warn("[MongoDB] Connection closed; will reconnect automatically on next request.");
          client = null;
          database = null;
          collectionsCache = null;
          activeUri = null;
        }
      });

      mongoClient.on("topologyClosed", () => {
        if (client === mongoClient) {
          client = null;
          database = null;
          collectionsCache = null;
          activeUri = null;
        }
      });

      client = mongoClient;
      database = db;
      collectionsCache = cols;
      lastInitError = null;
      lastDbActivityAt = Date.now();
      console.log(`[MongoDB] Connected successfully to database "${db.databaseName}".`);
    } catch (err: any) {
      lastInitError = err?.message || "Failed to connect to MongoDB";
      if (mongoClient) {
        try {
          await mongoClient.close();
        } catch {
          // Ignore close error
        }
      }
      throw err;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export async function resetDatabaseConnection(): Promise<void> {
  const prevClient = client;
  client = null;
  database = null;
  collectionsCache = null;
  activeUri = null;
  lastDbActivityAt = 0;
  if (prevClient) {
    try {
      await prevClient.close();
    } catch {
      // Ignore close error when tearing down dead sockets
    }
  }
}

export async function ensureDatabaseConnected(): Promise<MongoCollections> {
  if (collectionsCache && database && client) {
    const now = Date.now();
    if (now - lastDbActivityAt >= DB_IDLE_VERIFY_THRESHOLD_MS) {
      try {
        await database.command({ ping: 1 });
        lastDbActivityAt = Date.now();
        return collectionsCache;
      } catch {
        console.log("[MongoDB] Idle connection reset by remote peer; reconnecting...");
        await resetDatabaseConnection();
      }
    } else {
      return collectionsCache;
    }
  }
  await initDatabase();
  lastDbActivityAt = Date.now();
  return getCollections();
}

export async function runWithDbRetry<T>(
  operation: (cols: MongoCollections) => Promise<T>,
  maxAttempts: number = 3
): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const cols = await ensureDatabaseConnected();
    try {
      const result = await operation(cols);
      lastDbActivityAt = Date.now();
      return result;
    } catch (err: any) {
      lastError = err;
      if (err instanceof DbUnavailableError || !isTransientMongoError(err) || attempt >= maxAttempts) {
        throw err;
      }
      console.log(
        `[MongoDB] Connection reset during query; resetting pool and retrying (${attempt}/${maxAttempts})...`
      );
      await resetDatabaseConnection();
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
  throw lastError;
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    try {
      await client.close();
      console.log("[MongoDB] Connection closed cleanly.");
    } catch (err) {
      console.warn("[MongoDB] Error while closing connection:", err);
    } finally {
      client = null;
      database = null;
      collectionsCache = null;
      activeUri = null;
      lastDbActivityAt = 0;
    }
  }
}
