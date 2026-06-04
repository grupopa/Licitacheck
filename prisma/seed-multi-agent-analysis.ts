/* 
  Prisma schema for multi-agent analysis system
  (This file was incorrectly created with a .ts extension instead of .prisma. 
  It has been commented out to prevent TypeScript compiler errors during build.)

model AgentAnalysisResult {
  id              String   @id @default(cuid())
  analysisId      String
  agentName       String
  score           Int      // 0-100
  decision        String   // FAVORABLE, CAUTION, UNFAVORABLE, NEEDS_REVIEW
  summary         String
  keyFindings     Json     // Array of strings
  risks           Json     // Array of strings
  recommendations Json     // Array of strings
  confidence      String   // high, medium, low
  metadata        Json?    // Additional agent-specific data
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([analysisId, agentName])
  @@index([analysisId, score])
}

model FinalDecision {
  id              String   @id @default(cuid())
  analysisId      String   @unique
  decision        String   // PARTICIPAR, PARTICIPAR_COM_ATENCAO, NAO_PARTICIPAR, etc.
  confidence      String   // high, medium, low
  reasoning       String
  nextActions     Json     // Array of strings
  criticalRisks   Json     // Array of strings
  opportunities   Json     // Array of strings
  agentContributions Json?  // Array of agent influence data
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@index([analysisId])
}

model AnalysisWorkflow {
  id              String   @id @default(cuid())
  analysisId      String
  workflowType    String   // FULL, INCREMENTAL
  status          String   // PENDING, RUNNING, COMPLETED, FAILED, CANCELLED
  config          Json?    // Workflow configuration
  startTime       DateTime?
  endTime         DateTime?
  error           String?
  metadata        Json?    // Additional workflow data

  @@index([analysisId, status])
  @@index([status, startTime])
}

model AgentExecutionLog {
  id              String   @id @default(cuid())
  analysisId      String
  agentName       String
  executionId     String   // Workflow ID
  status          String   // SUCCESS, FAILED, TIMEOUT, RETRY
  startTime       DateTime
  endTime         DateTime?
  duration        Int?     // milliseconds
  error           String?
  retryCount      Int      @default(0)
  metadata        Json?    // Execution details

  @@index([analysisId, agentName])
  @@index([executionId, status])
}

model DecisionHistory {
  id              String   @id @default(cuid())
  analysisId      String
  version         Int
  decision        String
  confidence      String
  reasoning       String
  previousDecision String?
  changeReason    String?
  changedBy       String?  // User ID or system
  createdAt       DateTime @default(now())

  @@index([analysisId, version])
  @@index([analysisId, createdAt])
}
*/