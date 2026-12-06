// Vocabulary shared by the CV extractor (in the browser) and the founder-bio extractor
// (in scripts/data). Self-contained on purpose: Node runs it directly with type stripping.

/** [canonical name, pattern]. Order matters: specific before general. */
export const INSTITUTES: [string, RegExp][] = [
  ["IIT Bombay", /\bIIT[\s-]*(Bombay|B)\b|Indian Institute of Technology,?\s*Bombay/i],
  ["IIT Delhi", /\bIIT[\s-]*(Delhi|D)\b|Indian Institute of Technology,?\s*Delhi/i],
  ["IIT Madras", /\bIIT[\s-]*(Madras|M)\b|Indian Institute of Technology,?\s*Madras/i],
  ["IIT Kanpur", /\bIIT[\s-]*(Kanpur|K)\b|Indian Institute of Technology,?\s*Kanpur/i],
  ["IIT Kharagpur", /\bIIT[\s-]*(Kharagpur|KGP)\b|Indian Institute of Technology,?\s*Kharagpur/i],
  ["IIT Roorkee", /\bIIT[\s-]*(Roorkee|R)\b|Indian Institute of Technology,?\s*Roorkee/i],
  ["IIT Guwahati", /\bIIT[\s-]*(Guwahati|G)\b|Indian Institute of Technology,?\s*Guwahati/i],
  ["IIT Hyderabad", /\bIIT[\s-]*Hyderabad\b|Indian Institute of Technology,?\s*Hyderabad/i],
  ["IIT BHU", /\bIIT[\s-]*\(?BHU\)?|IIT[\s-]*Varanasi/i],
  ["IIT (ISM) Dhanbad", /\bIIT[\s-]*\(?ISM\)?|ISM Dhanbad/i],
  ["IIT", /\bIIT\b|Indian Institute of Technology/],
  ["IIIT Hyderabad", /\bIIIT[\s-]*(Hyderabad|H)\b/i],
  ["IIIT Delhi", /\bIIIT[\s-]*(Delhi|D)\b/i],
  ["IIIT Bangalore", /\bIIIT[\s-]*(Bangalore|Bengaluru|B)\b/i],
  ["IIIT", /\bIIIT\b/],
  ["IISc Bangalore", /\bIISc\b|Indian Institute of Science/i],
  ["BITS Pilani", /\bBITS\b|Birla Institute of Technology and Science/i],
  ["NIT Trichy", /\bNIT[\s-]*(Trichy|Tiruchirappalli)\b/i],
  ["NIT Surathkal", /\bNIT[\s-]*(Surathkal|K)\b|NITK/i],
  ["NIT Warangal", /\bNIT[\s-]*Warangal\b/i],
  ["NIT", /\bNIT\b|National Institute of Technology/],
  ["IIM Ahmedabad", /\bIIM[\s-]*(Ahmedabad|A)\b/i],
  ["IIM Bangalore", /\bIIM[\s-]*(Bangalore|B)\b/i],
  ["IIM Calcutta", /\bIIM[\s-]*(Calcutta|C)\b/i],
  ["IIM", /\bIIM\b|Indian Institute of Management/],
  ["ISB", /\bISB\b|Indian School of Business/],
  ["DTU", /\bDTU\b|Delhi Technological University|Delhi College of Engineering/i],
  ["NSUT", /\bNSUT\b|\bNSIT\b|Netaji Subhas/i],
  ["VIT", /\bVIT\b|Vellore Institute of Technology/],
  ["Manipal", /\bManipal\b/i],
  ["Jadavpur University", /Jadavpur/i],
  ["Anna University", /Anna University/i],
  ["COEP", /\bCOEP\b|College of Engineering,? Pune/i],
  ["Stanford", /\bStanford\b/i],
  ["MIT", /\bMIT\b|Massachusetts Institute of Technology/],
  ["Harvard", /\bHarvard\b|\bHBS\b/],
  ["Carnegie Mellon", /Carnegie Mellon|\bCMU\b/],
  ["UC Berkeley", /\bBerkeley\b/i],
  ["Wharton", /\bWharton\b/i],
  ["Columbia", /\bColumbia University\b/i],
  ["Georgia Tech", /Georgia Tech/i],
  ["University of Michigan", /University of Michigan/i],
  ["INSEAD", /\bINSEAD\b/],
  ["Oxford", /\bOxford\b/i],
  ["Cambridge", /\bCambridge\b/i],
];

/** Companies a reader would recognise in an Indian tech context. */
export const COMPANIES: string[] = [
  "Google", "Microsoft", "Amazon", "AWS", "Meta", "Facebook", "Apple", "Netflix", "Uber",
  "Flipkart", "Ola", "Swiggy", "Zomato", "Razorpay", "CRED", "Meesho", "PhonePe", "Paytm",
  "Myntra", "Zepto", "Freshworks", "Zoho", "Postman", "BrowserStack", "InMobi", "Dunzo",
  "Unacademy", "BYJU'S", "OYO", "Sprinklr", "NVIDIA", "Intel", "Qualcomm", "Samsung",
  "Twitter", "LinkedIn", "Stripe", "Atlassian", "Salesforce", "Oracle", "Adobe", "Walmart",
  "Goldman Sachs", "Morgan Stanley", "JP Morgan", "McKinsey", "BCG", "Bain", "Deloitte",
  "Accenture", "Infosys", "TCS", "Wipro", "Directi", "Media.net", "Ola Electric", "Nykaa",
  "Groww", "Zerodha", "Dream11", "ShareChat", "Udaan", "Rapido", "Cars24", "Lenskart",
  "Urban Company", "Delhivery", "BharatPe", "Juspay", "Chargebee", "Hasura", "Setu",
  "Cleartrip", "MakeMyTrip", "Snapdeal", "Ather", "Rivigo", "Practo", "Innovaccer",
  "Tower Research", "Sequoia", "Peak XV", "Accel", "Lightspeed", "Y Combinator",
  "Gojek", "Grab", "Shopify", "Databricks", "Snowflake", "Cisco", "VMware", "SAP",
  "IBM", "Bloomberg", "Visa", "Mastercard", "American Express", "Citi", "Barclays",
  "Rubrik", "Nutanix", "Uber Eats", "Airbnb", "Pinterest", "Spotify", "Coinbase",
  "OpenAI", "Anthropic", "DeepMind", "Hugging Face", "Sarvam", "Krutrim", "Swiggy Instamart",
];

export const SKILLS: string[] = [
  "Python", "TypeScript", "JavaScript", "Golang", "Rust", "Java", "Kotlin", "Swift",
  "C++", "Scala", "Ruby", "Elixir", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis",
  "Kafka", "Spark", "Airflow", "dbt", "React", "Next.js", "Node.js", "Vue", "Svelte",
  "Django", "FastAPI", "Flask", "Rails", "Spring", "GraphQL", "gRPC", "REST",
  "Docker", "Kubernetes", "Terraform", "AWS", "GCP", "Azure", "Linux", "CI/CD",
  "PyTorch", "TensorFlow", "JAX", "LLM", "LLMs", "RAG", "LangChain", "Transformers",
  "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "Data Engineering",
  "Distributed Systems", "Compilers", "Databases", "Security", "Observability",
  "Embedded", "Android", "iOS", "Flutter", "React Native", "Figma", "Tailwind",
  "WebGPU", "WebAssembly", "Prometheus", "Grafana", "Elasticsearch", "OpenSearch",
];

/** Sector words a user might say, mapped onto the startup tags they mean. */
export const SECTORS: Record<string, string[]> = {
  "AI": ["Artificial Intelligence", "AI", "Generative AI", "Machine Learning", "AI Assistant"],
  "Developer tools": ["Developer Tools", "API", "Open Source", "DevOps"],
  "Infrastructure": ["Infrastructure", "Cloud Computing", "DevOps", "Data Engineering", "Security"],
  "SaaS": ["SaaS", "B2B", "Enterprise Software", "Workflow Automation"],
  "Fintech": ["Fintech", "Payments", "Banking as a Service", "Finance"],
  "Data": ["Analytics", "Data Engineering", "Big Data"],
};

/** Tool names that are never ordinary English words, so lowercase use still counts. */
const LOWERCASE_OK = new Set([
  "Python", "TypeScript", "JavaScript", "Golang", "Kotlin", "PostgreSQL", "MongoDB", "Kubernetes",
  "Terraform", "PyTorch", "TensorFlow", "Django", "FastAPI", "GraphQL", "Docker", "Elasticsearch",
  "OpenSearch", "Prometheus", "Grafana", "LangChain", "Airflow", "WebAssembly", "WebGPU", "Node.js", "Next.js",
]);

export const SPAM_PHRASES: string[] = [
  "act now", "guaranteed", "100%", "risk-free", "limited time", "click here", "urgent",
  "dear sir", "dear madam", "to whom it may concern", "i hope this email finds you well",
  "synergy", "revolutionary", "game-changer", "game changer", "rockstar", "ninja",
  "passionate about everything", "free", "!!!", "$$$", "winner", "no obligation",
];

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The canonical institutes named in a text (specific names win over generic ones). */
export function findInstitutes(text: string): string[] {
  const found: string[] = [];
  for (const [name, re] of INSTITUTES) {
    if (!re.test(text)) continue;
    // "IIT" alone is redundant when a specific IIT was already found.
    if (found.some((f) => f.startsWith(name + " ") || f.startsWith(name + " ("))) continue;
    found.push(name);
  }
  return found;
}

export function findCompanies(text: string): string[] {
  const found: string[] = [];
  for (const c of COMPANIES) {
    const re = new RegExp(`(^|[^A-Za-z0-9])${escapeRe(c)}(?=$|[^A-Za-z0-9])`, c === c.toUpperCase() ? "" : "i");
    if (re.test(text) && !found.includes(c)) found.push(c);
  }
  // "Uber Eats" also matches "Uber": keep the longer one only.
  return found.filter((c) => !found.some((o) => o !== c && o.includes(c) && new RegExp(escapeRe(o), "i").test(text)));
}

export function findSkills(text: string): string[] {
  const found: string[] = [];
  // "Go" is an English word: only count it next to programming context.
  if (/\bGo\b(?=\s*(?:,|\/|\(|lang|programming|developer|services?|backend|microservices|operator|code|and (?:Rust|Python|Java)))|(?:Python|Rust|Java|TypeScript|Kotlin),\s*Go\b/.test(text))
    found.push("Go");
  for (const s of SKILLS) {
    // Case-sensitive, so "spring" or "rust" in a sentence is not a skill; long names
    // are also accepted in all lowercase ("kubernetes", "postgresql").
    const body = escapeRe(s) + (LOWERCASE_OK.has(s) ? `|${escapeRe(s.toLowerCase())}` : "");
    const re = new RegExp(`(^|[^A-Za-z0-9+#.])(?:${body})(?=$|[^A-Za-z0-9+#])`);
    if (re.test(text)) {
      const canon = s === "Golang" ? "Go" : s === "LLMs" ? "LLM" : s;
      if (!found.includes(canon)) found.push(canon);
    }
  }
  return found;
}
