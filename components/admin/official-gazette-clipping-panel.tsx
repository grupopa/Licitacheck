"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Loader2, Plus, Search, Play, Pause, Eye, EyeOff, Trash2,
  AlertTriangle, CheckCircle, FileText, Globe, BarChart3,
  Activity, ExternalLink, ChevronDown, RefreshCw
} from "lucide-react";
import { cn } from "@/lib/utils";
import { maskCnpj } from "@/lib/cnpj";

type Tab = "monitores" | "alertas" | "publicacoes" | "busca" | "diagnostico";

export function OfficialGazetteClippingPanel() {
  const [tab, setTab] = useState<Tab>("monitores");

  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: "monitores", label: "Monitores", icon: <Activity className="w-4 h-4" /> },
    { key: "alertas", label: "Alertas", icon: <AlertTriangle className="w-4 h-4" /> },
    { key: "publicacoes", label: "Publicacoes", icon: <FileText className="w-4 h-4" /> },
    { key: "busca", label: "Busca Manual", icon: <Search className="w-4 h-4" /> },
    { key: "diagnostico", label: "Diagnostico", icon: <BarChart3 className="w-4 h-4" /> }
  ];

  return (
    <div className="mt-6">
      <div className="flex gap-1 border-b border-border mb-6 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
              tab === t.key
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === "monitores" && <MonitoresTab />}
      {tab === "alertas" && <AlertasTab />}
      {tab === "publicacoes" && <PublicacoesTab />}
      {tab === "busca" && <BuscaManualTab />}
      {tab === "diagnostico" && <DiagnosticoTab />}
    </div>
  );
}

function MonitoresTab() {
  const [monitors, setMonitors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<any>(null);

  const [form, setForm] = useState({
    name: "",
    source: "QUERIDO_DIARIO",
    terms: "",
    publicationTypes: [] as string[],
    territoryIds: "",
    startDate: "",
    endDate: ""
  });

  const fetchMonitors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/official-gazette/monitors");
      const data = await res.json();
      setMonitors(data.monitors ?? []);
    } catch (err) {
      setError("Falha ao carregar monitores.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMonitors(); }, [fetchMonitors]);

  const handleCreate = async () => {
    const terms = form.terms.split("\n").map(s => s.trim()).filter(Boolean);
    if (!form.name || terms.length === 0) return;

    const res = await fetch("/api/admin/official-gazette/monitors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        source: form.source,
        terms,
        publicationTypes: form.publicationTypes.length > 0 ? form.publicationTypes : undefined,
        territoryIds: form.territoryIds ? form.territoryIds.split(",").map(s => s.trim()) : undefined,
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined
      })
    });

    if (res.ok) {
      setShowCreate(false);
      setForm({ name: "", source: "QUERIDO_DIARIO", terms: "", publicationTypes: [], territoryIds: "", startDate: "", endDate: "" });
      fetchMonitors();
    }
  };

  const handleRun = async (id: string) => {
    setRunningId(id);
    setRunResult(null);
    const res = await fetch(`/api/admin/official-gazette/monitors/${id}/run`, { method: "POST" });
    const data = await res.json();
    setRunResult(data.result);
    setRunningId(null);
    fetchMonitors();
  };

  const handleToggle = async (id: string, active: boolean) => {
    await fetch(`/api/admin/official-gazette/monitors/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !active })
    });
    fetchMonitors();
  };

  const pubTypes = ["BIDDING_NOTICE", "CONTRACT_EXTRACT", "HOMOLOGATION", "ADJUDICATION", "SUSPENSION", "REOPENING", "RECTIFICATION", "OTHER"];
  const typeLabels: Record<string, string> = {
    BIDDING_NOTICE: "Aviso de Licitação", CONTRACT_EXTRACT: "Extrato de Contrato",
    HOMOLOGATION: "Homologação", ADJUDICATION: "Adjudicação",
    SUSPENSION: "Suspensão", REOPENING: "Reabertura",
    RECTIFICATION: "Retificação", OTHER: "Outro"
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-semibold text-lg">Monitores de Diario Oficial</h2>
        <button onClick={() => setShowCreate(!showCreate)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-foreground rounded-lg text-sm hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Novo Monitor
        </button>
      </div>

      {showCreate && (
        <div className="bg-background border border-border rounded-lg p-4 mb-6 space-y-3">
          <h3 className="font-medium">Criar Monitor</h3>
          <input className="w-full border rounded px-3 py-2 text-sm" placeholder="Nome do monitor" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <textarea className="w-full border rounded px-3 py-2 text-sm" rows={3} placeholder="Termos (um por linha)" value={form.terms} onChange={e => setForm({ ...form, terms: e.target.value })} />
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Tipos de publicação</label>
            <div className="flex flex-wrap gap-2">
              {pubTypes.map(pt => (
                <label key={pt} className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={form.publicationTypes.includes(pt)} onChange={() => {
                    setForm(f => ({
                      ...f,
                      publicationTypes: f.publicationTypes.includes(pt)
                        ? f.publicationTypes.filter(t => t !== pt)
                        : [...f.publicationTypes, pt]
                    }));
                  }} />
                  {typeLabels[pt] ?? pt}
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input className="border rounded px-3 py-2 text-sm" placeholder="Territory IDs (ex: 3550308,3304557)" value={form.territoryIds} onChange={e => setForm({ ...form, territoryIds: e.target.value })} />
            <div className="flex gap-2">
              <input className="border rounded px-3 py-2 text-sm flex-1" type="date" placeholder="Data inicio" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
              <input className="border rounded px-3 py-2 text-sm flex-1" type="date" placeholder="Data fim" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="px-4 py-2 bg-blue-600 text-foreground rounded-lg text-sm">Criar</button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 border rounded-lg text-sm">Cancelar</button>
          </div>
        </div>
      )}

      {runResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 mb-6">
          <h3 className="font-medium text-emerald-800 mb-2">Monitor executado com sucesso.</h3>
          <div className="grid grid-cols-4 gap-3 text-sm">
            <div><span className="text-muted-foreground">Encontradas:</span> <strong>{runResult?.totalPublicationsFetched}</strong></div>
            <div><span className="text-muted-foreground">Salvas:</span> <strong>{runResult?.newPublicationsSaved}</strong></div>
            <div><span className="text-muted-foreground">Duplicadas:</span> <strong>{runResult?.duplicatesSkipped}</strong></div>
            <div><span className="text-muted-foreground">Alertas:</span> <strong>{runResult?.alertsCreated}</strong></div>
            <div className="col-span-4"><span className="text-muted-foreground">Tempo:</span> <strong>{runResult?.executionTimeMs}ms</strong></div>
          </div>
          {runResult?.errors?.length > 0 && <p className="text-red-600 text-xs mt-2">{runResult.errors.join("; ")}</p>}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : error ? (
        <p className="text-red-600 text-sm">{error}</p>
      ) : monitors.length === 0 ? (
        <p className="text-muted-foreground text-sm py-8 text-center">Nenhum monitor configurado. Crie um monitor acima.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left p-3 font-medium">Nome</th>
                <th className="text-left p-3 font-medium">Termos</th>
                <th className="text-left p-3 font-medium">Ativo</th>
                <th className="text-left p-3 font-medium">Ultima execucao</th>
                <th className="text-left p-3 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((m: any) => (
                <tr key={m.id} className="border-b border-border hover:bg-muted">
                  <td className="p-3 font-medium">{m.name}</td>
                  <td className="p-3 max-w-[200px] truncate" title={(m.terms as any).join(", ")}>{(m.terms as any).slice(0, 3).join(", ")}{(m.terms as any).length > 3 ? "..." : ""}</td>
                  <td className="p-3">
                    <span className={cn("text-xs px-2 py-0.5 rounded-full", m.isActive ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-muted-foreground")}>
                      {m.isActive ? "Ativo" : "Inativo"}
                    </span>
                  </td>
                  <td className="p-3 text-muted-foreground text-xs">{m.lastRunAt ? new Date(m.lastRunAt).toLocaleString("pt-BR") : "Nunca"}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleRun(m.id)} disabled={runningId === m.id} className="p-1.5 rounded hover:bg-emerald-50 text-emerald-600" title="Executar">
                        {runningId === m.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                      </button>
                      <button onClick={() => handleToggle(m.id, m.isActive)} className={cn("p-1.5 rounded", m.isActive ? "hover:bg-amber-50 text-amber-600" : "hover:bg-emerald-50 text-emerald-600")} title={m.isActive ? "Desativar" : "Ativar"}>
                        {m.isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AlertasTab() {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("NEW");
  const [pubTypeFilter, setPubTypeFilter] = useState<string>("");

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/official-gazette/alerts?${params.toString()}`);
      const data = await res.json();
      let filtered = data.alerts ?? [];
      if (pubTypeFilter) filtered = filtered.filter((a: any) => a.publication?.publicationType === pubTypeFilter);
      setAlerts(filtered);
    } catch (err) {
      setError("Falha ao carregar alertas.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, pubTypeFilter]);

  useEffect(() => { fetchAlerts(); }, [fetchAlerts]);

  const updateStatus = async (id: string, status: string) => {
    await fetch(`/api/admin/official-gazette/alerts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    fetchAlerts();
  };

  const markAllSeen = async () => {
    const ids = alerts.filter((a: any) => a.status === "NEW").map((a: any) => a.id);
    if (ids.length === 0) return;
    await fetch("/api/admin/official-gazette/alerts/bulk", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, status: "SEEN" })
    });
    fetchAlerts();
  };

  const statusColor: Record<string, string> = {
    NEW: "bg-blue-50 text-blue-700",
    SEEN: "bg-emerald-50 text-emerald-700",
    DISMISSED: "bg-neutral-100 text-muted-foreground"
  };

  const statusLabel: Record<string, string> = { NEW: "Novo", SEEN: "Visto", DISMISSED: "Descartado" };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-semibold text-lg">Alertas</h2>
        <div className="flex items-center gap-2">
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border rounded px-3 py-1.5 text-sm">
            <option value="NEW">Novos</option>
            <option value="SEEN">Vistos</option>
            <option value="DISMISSED">Descartados</option>
            <option value="">Todos</option>
          </select>
          <select value={pubTypeFilter} onChange={e => setPubTypeFilter(e.target.value)} className="border rounded px-3 py-1.5 text-sm">
            <option value="">Todos os tipos</option>
            <option value="BIDDING_NOTICE">Aviso de Licitação</option>
            <option value="CONTRACT_EXTRACT">Extrato de Contrato</option>
            <option value="HOMOLOGATION">Homologação</option>
            <option value="SUSPENSION">Suspensão</option>
            <option value="OTHER">Outro</option>
          </select>
          <button onClick={markAllSeen} className="px-3 py-1.5 text-sm border rounded hover:bg-neutral-100">Marcar todos como vistos</button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : alerts.length === 0 ? (
        <p className="text-muted-foreground text-sm py-8 text-center">Nenhum alerta encontrado para os filtros atuais.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left p-3 font-medium w-24">Status</th>
                <th className="text-left p-3 font-medium">Termo</th>
                <th className="text-left p-3 font-medium">Tipo</th>
                <th className="text-left p-3 font-medium">Publicacao</th>
                <th className="text-left p-3 font-medium">Data</th>
                <th className="text-left p-3 font-medium">Trecho</th>
                <th className="text-left p-3 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a: any) => (
                <tr key={a.id} className="border-b border-border hover:bg-muted">
                  <td className="p-3">
                    <span className={cn("text-xs px-2 py-0.5 rounded-full", statusColor[a.status])}>{statusLabel[a.status]}</span>
                  </td>
                  <td className="p-3 font-medium">{a.matchedTerm}</td>
                  <td className="p-3 text-xs">{typeLabels[a.publicationType] ?? a.publicationType}</td>
                  <td className="p-3 max-w-[200px] truncate" title={a.publication?.title}>{a.publication?.title ?? a.publication?.diaryName ?? "-"}</td>
                  <td className="p-3 text-muted-foreground text-xs whitespace-nowrap">{a.publication?.publicationDate ?? "-"}</td>
                  <td className="p-3 max-w-[250px] truncate text-xs text-muted-foreground">{(a.publication?.text ?? "").slice(0, 150)}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      {a.publication?.sourceUrl && (
                        <a href={a.publication.sourceUrl} target="_blank" rel="noopener noreferrer" className="p-1 rounded hover:bg-blue-50 text-blue-600" title="Link original">
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                      {a.status !== "SEEN" && (
                        <button onClick={() => updateStatus(a.id, "SEEN")} className="p-1 rounded hover:bg-emerald-50 text-emerald-600" title="Marcar como visto"><Eye className="w-4 h-4" /></button>
                      )}
                      {a.status !== "DISMISSED" && (
                        <button onClick={() => updateStatus(a.id, "DISMISSED")} className="p-1 rounded hover:bg-amber-50 text-amber-600" title="Descartar"><EyeOff className="w-4 h-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PublicacoesTab() {
  const [pubs, setPubs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pubTypeFilter, setPubTypeFilter] = useState("");
  const [selected, setSelected] = useState<any>(null);

  const fetchPubs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (pubTypeFilter) params.set("publicationType", pubTypeFilter);
      const res = await fetch(`/api/admin/official-gazette/publications?${params.toString()}`);
      const data = await res.json();
      setPubs(data.publications ?? []);
    } catch (err) {
      // silent
    } finally {
      setLoading(false);
    }
  }, [pubTypeFilter]);

  useEffect(() => { fetchPubs(); }, [fetchPubs]);

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-semibold text-lg">Publicacoes Salvas</h2>
        <select value={pubTypeFilter} onChange={e => setPubTypeFilter(e.target.value)} className="border rounded px-3 py-1.5 text-sm">
          <option value="">Todos os tipos</option>
          <option value="BIDDING_NOTICE">Aviso de Licitação</option>
          <option value="CONTRACT_EXTRACT">Extrato de Contrato</option>
          <option value="HOMOLOGATION">Homologação</option>
          <option value="SUSPENSION">Suspensão</option>
          <option value="OTHER">Outro</option>
        </select>
      </div>

      {selected && (
        <div className="bg-background border border-border rounded-lg p-4 mb-6">
          <div className="flex justify-between items-start mb-3">
            <h3 className="font-medium">{selected.title ?? selected.diaryName ?? "Sem titulo"}</h3>
            <button onClick={() => setSelected(null)} className="text-muted-foreground hover:text-foreground">&times;</button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm mb-3">
            <div><span className="text-muted-foreground">Fonte:</span> {selected.source}</div>
            <div><span className="text-muted-foreground">Tipo:</span> {typeLabels[selected.publicationType] ?? selected.publicationType}</div>
            <div><span className="text-muted-foreground">Data:</span> {selected.publicationDate}</div>
            <div><span className="text-muted-foreground">Cidade:</span> {selected.city} / {selected.state}</div>
            <div><span className="text-muted-foreground">Termos:</span> {(selected.matchedTerms as any)?.join(", ")}</div>
            {selected.relatedCnpjs?.length > 0 && <div><span className="text-muted-foreground">CNPJs:</span> {selected.relatedCnpjs.map((c: string) => maskCnpj(c)).join(", ")}</div>}
          </div>
          {selected.sourceUrl && <a href={selected.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 text-sm flex items-center gap-1 mb-3"><ExternalLink className="w-3 h-3" /> Link original</a>}
          <pre className="text-xs text-muted-foreground bg-muted p-3 rounded whitespace-pre-wrap max-h-96 overflow-y-auto">{selected.text}</pre>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : pubs.length === 0 ? (
        <p className="text-muted-foreground text-sm py-8 text-center">Nenhuma publicacao salva.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="text-left p-3 font-medium">Data</th>
                <th className="text-left p-3 font-medium">Tipo</th>
                <th className="text-left p-3 font-medium">Cidade/UF</th>
                <th className="text-left p-3 font-medium">Titulo</th>
                <th className="text-left p-3 font-medium">Trecho</th>
                <th className="text-left p-3 font-medium">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {pubs.map((p: any) => (
                <tr key={p.id} className="border-b border-border hover:bg-muted">
                  <td className="p-3 text-muted-foreground text-xs whitespace-nowrap">{p.publicationDate ?? "-"}</td>
                  <td className="p-3 text-xs">{typeLabels[p.publicationType] ?? p.publicationType}</td>
                  <td className="p-3 text-xs">{p.city ?? "-"}/{p.state ?? "-"}</td>
                  <td className="p-3 max-w-[200px] truncate" title={p.title}>{p.title ?? p.diaryName ?? "-"}</td>
                  <td className="p-3 max-w-[250px] truncate text-xs text-muted-foreground">{(p.text ?? "").slice(0, 120)}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setSelected(p)} className="p-1 rounded hover:bg-blue-50 text-blue-600" title="Ver detalhes"><Eye className="w-4 h-4" /></button>
                      {p.sourceUrl && (
                        <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="p-1 rounded hover:bg-blue-50 text-blue-600"><ExternalLink className="w-4 h-4" /></a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function BuscaManualTab() {
  const [query, setQuery] = useState("");
  const [terms, setTerms] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [limit, setLimit] = useState(10);
  const [saveMode, setSaveMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async () => {
    const q = query.trim();
    const t = terms.trim();
    if (!q && !t) return;

    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (t) params.set("terms", t);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      params.set("limit", String(limit));
      params.set("save", String(saveMode));

      const res = await fetch(`/api/admin/official-gazette/search?${params.toString()}`);
      const data = await res.json();
      setResult(data.result);
    } catch (err) {
      setError("Falha ao buscar.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h2 className="font-semibold text-lg mb-4">Busca Manual</h2>

      <div className="bg-background border border-border rounded-lg p-4 mb-6 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Busca (query simples)</label>
            <input className="w-full border rounded px-3 py-2 text-sm" placeholder="ex: pregão eletrônico" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Termos multiplos (separados por virgula)</label>
            <input className="w-full border rounded px-3 py-2 text-sm" placeholder="aviso de licitação, extrato de contrato" value={terms} onChange={e => setTerms(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <input className="border rounded px-3 py-2 text-sm" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
          <input className="border rounded px-3 py-2 text-sm" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
          <input className="border rounded px-3 py-2 text-sm" type="number" min={1} max={50} value={limit} onChange={e => setLimit(Number(e.target.value))} />
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={saveMode} onChange={e => setSaveMode(e.target.checked)} />
            Salvar publicações encontradas no clipping
          </label>
          {saveMode && <span className="text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Salvando no banco</span>}
          {!saveMode && <span className="text-xs text-muted-foreground bg-neutral-100 px-2 py-0.5 rounded">Pré-visualizar sem salvar</span>}
        </div>
        <button onClick={handleSearch} disabled={loading || (!query && !terms)} className="px-4 py-2 bg-blue-600 text-foreground rounded-lg text-sm disabled:opacity-50 flex items-center gap-2">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          {saveMode ? "Buscar e salvar no clipping" : "Pré-visualizar sem salvar"}
        </button>
      </div>

      {error && <p className="text-red-600 text-sm mb-4">{error}</p>}

      {result && (
        <div className="bg-background border border-border rounded-lg p-4">
          <h3 className="font-medium mb-3">Resultado da busca</h3>
          <div className="grid grid-cols-3 gap-3 text-sm mb-4">
            <div><span className="text-muted-foreground">Encontradas:</span> <strong>{result.totalFetched}</strong></div>
            <div><span className="text-muted-foreground">Tempo:</span> <strong>{result.executionMs}ms</strong></div>
            {saveMode && <div><span className="text-muted-foreground">Salvas:</span> <strong>{result.publicationsSaved}</strong></div>}
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs text-muted-foreground mb-4">
            {Object.entries(result.byType ?? {}).map(([type, count]: any) => (
              <div key={type} className="flex justify-between bg-muted px-2 py-1 rounded">
                <span>{typeLabels[type] ?? type}:</span>
                <span className="font-medium">{count}</span>
              </div>
            ))}
          </div>
          {result.publications?.length > 0 && (
            <div className="text-xs text-muted-foreground space-y-1 max-h-64 overflow-y-auto">
              {result.publications.slice(0, 10).map((p: any, i: number) => (
                <div key={i} className="flex items-start gap-2 bg-muted p-2 rounded">
                  <span className="text-blue-600 font-mono shrink-0">{p.publicationType?.slice(0, 4) ?? "?"}</span>
                  <span className="truncate">{p.title ?? (p.text ?? "").slice(0, 80)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiagnosticoTab() {
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/connectors/querido-diario/search?q=teste&forceTest=true");
        const data = await res.json();
        setHealth(data);
      } catch { /* ignore */ } finally { setLoading(false); }
    })();
  }, []);

  if (loading) return <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>;

  return (
    <div>
      <h2 className="font-semibold text-lg mb-4">Diagnostico do Conector</h2>
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-background border border-border rounded-lg p-4">
          <h3 className="font-medium text-sm mb-3">Querido Diario</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Status:</span> <span className={health?.connectorHealth?.enabled ? "text-emerald-600" : "text-muted-foreground"}>{health?.connectorHealth?.enabled ? "Ativo" : "Desabilitado"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">API URL:</span> <span className="text-xs font-mono">{health?.connectorHealth?.apiBaseUrl ?? "-"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Feature flag:</span> <span className="text-xs font-mono">{health?.connectorHealth?.featureFlag ?? "ENABLE_QUERIDO_DIARIO_CONNECTOR"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Health check:</span> <span className={health?.apiHealth?.ok ? "text-emerald-600" : "text-red-600"}>{health?.apiHealth?.ok ? "OK" : "Falha"}</span></div>
          </div>
        </div>
        <div className="bg-background border border-border rounded-lg p-4">
          <h3 className="font-medium text-sm mb-3">Resumo</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Alertas novos:</span> <span className="font-medium text-blue-600">-</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Publicacoes salvas:</span> <span className="font-medium">-</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Monitores ativos:</span> <span className="font-medium">-</span></div>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground mt-6">
        Os dados do Querido Diario sao publicacoes oficiais em texto livre. O LicitaCheck classifica e organiza os resultados, mas nao cria oportunidades automaticamente nesta fase.
      </p>
    </div>
  );
}

const typeLabels: Record<string, string> = {
  BIDDING_NOTICE: "Aviso de Licitação", CONTRACT_EXTRACT: "Extrato de Contrato",
  HOMOLOGATION: "Homologação", ADJUDICATION: "Adjudicação",
  SUSPENSION: "Suspensão", REOPENING: "Reabertura",
  RECTIFICATION: "Retificação", OTHER: "Outro"
};
