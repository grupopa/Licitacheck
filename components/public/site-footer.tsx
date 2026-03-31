import Image from "next/image";
import Link from "next/link";

import { APP_NAME } from "@/lib/constants";

export function SiteFooter() {
  return (
  grupopa
  You are a senior product designer and senior frontend engineer specialized in B2B SaaS dashboards.
  
  I already redesigned my public landing page. Now I need to redesign the INTERNAL application interface of my SaaS without changing the core functionality.
  
  Product context: This is a SaaS called LicitaCheck for Brazilian public procurement intelligence. Users analyze public bids, review edital data, evaluate competitors by CNPJ, identify documentary/commercial risk, and organize the bid pipeline.
  
  Important constraint: Do NOT change business logic or core functionality. Do NOT remove features. Do NOT invent unrelated modules. Your job is to redesign the internal product UI/UX so the existing product feels clearer, more professional, more premium, and more operationally efficient.
  
  Main issue: The inside of the app still feels like the old product. It may have too much information spread around, weak hierarchy, too many competing blocks, and poor task flow. I want it to feel like a serious B2B operating system for bid intelligence.
  
  Main goal: Keep the same capabilities, but reorganize the experience so users can:
  
  understand each screen quickly
  identify the main action fast
  move through the workflow with less friction
  focus on decision-making instead of visual noise
  UX strategy: Design the product around the real workflow:
  
  Encontrar
  Avaliar
  Decidir
  Agir
  The interface must feel like an operational decision platform, not a generic admin panel.
  
  Design principles:
  
  One screen, one main purpose
  Strong visual hierarchy
  Fewer competing cards and blocks
  Reduce cognitive load
  Clear primary action on each screen
  Clean spacing and rhythm
  Minimal but premium SaaS design
  Consistent layout patterns across screens
  High readability and accessibility
  Mobile-responsive where relevant, but primarily optimized for desktop workflow
  Visual style: Use the same cleaner visual direction as the landing page:
  
  white or near-white backgrounds
  dark text
  strong blue as primary brand color
  green used only for positive states and main CTA
  red/orange only for alerts and risk
  soft gray borders
  minimal decorative elements
  no noisy background patterns
  no excessive badges/pills
  no overly dark heavy panels dominating the app
  Suggested palette:
  
  Background: #FFFFFF
  Secondary background: #F5F7FA
  Primary text: #0B0F1A
  Secondary text: #475467
  Primary brand: #2563EB
  Positive/CTA: #22C55E
  Border: #E5E7EB
  Warning: #F59E0B
  Danger: #EF4444
  Information architecture: Reorganize the internal app with a clean sidebar and clear sections.
  
  Suggested sidebar:
  
  Dashboard
  Licitações
  Análises
  Concorrentes
  Pipeline
  Relatórios
  Configurações
  If the current app already has similar modules, preserve them but reorganize with this logic.
  
  Key screens to redesign:
  
  Dashboard Goal: Show operational priorities, not random stats.
  The dashboard should include:
  
  new opportunities
  pending analyses
  high-risk items
  approved opportunities
  action queue / what needs attention now
  It should answer: “What do I need to work on right now?”
  
  Use:
  
  concise KPI cards
  one main priority panel
  recent activity list
  operational status summary
  Licitações list page Goal: Make bid opportunities easy to scan and prioritize.
  Include:
  
  clean filters
  search
  status chips used sparingly
  sortable table or card/table hybrid
  clear priority/risk markers
  clear CTA to open analysis
  The list should prioritize:
  
  órgão
  objeto
  data
  status
  fit/relevance
  risk indicator
  Bid analysis page This is a critical screen.
  The page should feel like a decision cockpit.
  
  Suggested layout: Top area:
  
  process title
  órgão
  dates
  status
  main CTA
  Main content: Left column:
  
  executive summary
  object description
  lots/items
  important requirements
  document excerpts / evidence
  Right column:
  
  viability score
  documentary risk
  commercial fit
  alerts
  recommended next action
  Lower sections:
  
  checklist
  attachments
  notes
  audit trail if available
  Important: Do not create visual clutter. This page must help the user decide whether to enter the bid.
  
  Competitor analysis page Goal: Make competitor review feel like an audit, not just a raw CNPJ lookup.
  Sections:
  
  company overview
  registration data
  found documents
  risk signals
  possible issues / challenge points
  notes / evidence
  Use a more forensic, audit-like structure.
  
  Pipeline page Goal: Organize the opportunity workflow commercially.
  Suggested columns/stages:
  
  Nova oportunidade
  Em triagem
  Em análise
  Aprovada
  Descartada
  Acompanhamento / recurso
  Keep it clean and useful. Do not overload cards with too much data.
  
  Reports page Goal: Make reports feel executive and exportable.
  Possible structure:
  
  summary cards
  filters
  analysis results
  risk distribution
  operational outcomes
  Component rules:
  
  Reusable cards
  Reusable headers
  Reusable section blocks
  Reusable tables
  Reusable status components
  Reusable risk indicator component
  Reusable score badge component
  Reusable empty state component
  Status design: Create a consistent system for:
  
  success
  warning
  danger
  neutral
  pending
  Use color and iconography consistently, without overdoing it.
  
  Copy direction: Use concise, professional Portuguese UI copy. Avoid jargon overload. Avoid long paragraphs. Prefer labels that support action and decision.
  
  Examples of internal tone:
  
  “Risco documental alto”
  “Análise pendente”
  “Compatibilidade comercial moderada”
  “Próxima ação recomendada”
  “Trechos relevantes do edital”
  “Sinais encontrados na documentação”
  Technical instructions:
  
  Use React + Tailwind CSS
  Use modular components
  Keep code production-ready
  Keep layout and spacing highly consistent
  Use lucide-react icons if needed
  Keep animations subtle
  Do not use visual gimmicks
  Prefer composable layout architecture
  Preserve functionality hooks/data structures where possible
  Focus on UI/UX refactor, not business logic rewrite
  What I want:
  
  Redesign the internal app shell
  Redesign the major product screens listed above
  Preserve features, but improve layout, hierarchy and usability
  Make the app feel like a premium B2B SaaS operating system
  Return production-ready React + Tailwind code
  Do not explain strategy — implement the redesign
  GitHub Copilot
  I'll help you redesign the internal application interface of LicitaCheck. Let me start by exploring the current structure to understand what 
    <footer className="border-t border-[#93C5FD] bg-[#2563EB]">
      <div className="grid w-full gap-6 px-4 py-10 text-sm text-white/90 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
        <div>
          <Image
            src="/brand/licitacheck-logo.png"
            alt={`${APP_NAME} logo`}
            width={945}
            height={300}
            className="h-14 w-auto sm:h-16"
          />
          <p className="mt-3 max-w-2xl leading-6 text-white/90">
            Plataforma para Busca e analise de editais e verificacao de competidores por CNPJ, revisao documental e organizacao
            de indicios para decisao em licitacoes.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/pricing" className="transition-colors hover:text-white">
            Precos
          </Link>
          <Link href="/login" className="transition-colors hover:text-white">
            Entrar
          </Link>
          <Link href="/register" className="transition-colors hover:text-white">
            Criar conta
          </Link>
          <a href="/termos" className="transition-colors hover:text-white">
            Termos de uso
          </a>
          <a href="/privacidade" className="transition-colors hover:text-white">
            Politica de privacidade
          </a>
          <a href="mailto:contato@licitacheck.local" className="transition-colors hover:text-white">
            Contato comercial
          </a>
        </div>
      </div>
    </footer>
  );
}

