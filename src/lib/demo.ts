// A fictional demo profile so a reviewer can run the whole flow in a minute without
// uploading anything. Ananya Rao is not a real person.
export const DEMO_CV = `Ananya Rao
Final-year B.Tech student in Computer Science, looking for a backend or AI engineering role
Bengaluru, India · ananya.demo@example.com · github.com/ananya-demo

Education
B.Tech in Computer Science and Engineering, IIT Delhi, 2022–2026
CGPA 8.6/10

Experience
SDE Intern at Swiggy, Bengaluru (May–July 2025)
- Built a Go service that batches order events into Kafka, cutting p95 latency by 30%
- Added Prometheus metrics and Grafana dashboards for the dispatch team
Research Intern, Data Systems Lab, IIT Delhi (Dec 2024–Feb 2025)
- Benchmarked PostgreSQL and Redis for time-series workloads

Projects
Ledgerline - an open-source CLI that reconciles UPI statements with Python and SQLite
Askdocs - a RAG assistant over college notes using LLMs, FastAPI and React
Tinyprobe - a small Kubernetes operator for health checks, written in Go

Skills
Python, TypeScript, Go, SQL, PostgreSQL, Redis, Kafka, React, Next.js, FastAPI, Docker, Kubernetes, LLM, RAG

Interests
AI, developer tools, infrastructure, SaaS
`;

export const DEMO_PREFS = {
  sectors: ["AI", "Developer tools", "Infrastructure"],
  stages: ["Early"],
  cities: ["Bengaluru"],
  openToRelocate: true,
  remoteOk: true,
  lookingFor: "a backend or AI engineering role at an early-stage startup, starting mid-2026",
};
