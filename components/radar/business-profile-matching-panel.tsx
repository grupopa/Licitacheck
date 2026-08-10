"use client";

import { useCallback, useEffect, useState } from "react";
import { Save, RefreshCw, AlertCircle, CheckCircle2, Plus, X, Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface BusinessProfileMatchingData {
  keywordHints: string[];
  areasOfExpertise: string[];
  avoidedKeywords: string[];
  embeddingLastUpdated: string | null;
}

interface TagInputProps {
  label: string;
  description: string;
  placeholder: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  maxTags?: number;
  variant?: "default" | "danger";
  warningText?: string;
}

function TagInput({
  label,
  description,
  placeholder,
  tags,
  onChange,
  maxTags = 100,
  variant = "default",
  warningText,
}: TagInputProps) {
  const [inputValue, setInputValue] = useState("");

  const addTag = useCallback(
    (value: string) => {
      const trimmed = value.trim().toLowerCase();
      if (!trimmed || tags.length >= maxTags) return;
      if (tags.some((t) => t.toLowerCase() === trimmed)) return;
      onChange([...tags, trimmed]);
      setInputValue("");
    },
    [tags, maxTags, onChange]
  );

  const removeTag = useCallback(
    (index: number) => {
      const newTags = [...tags];
      newTags.splice(index, 1);
      onChange(newTags);
    },
    [tags, onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (inputValue.trim()) {
        addTag(inputValue);
      }
    } else if (e.key === "Backspace" && !inputValue && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <Label className="text-sm font-medium">{label}</Label>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
        <span className="text-xs text-muted-foreground">
          {tags.length}/{maxTags}
        </span>
      </div>

      <div className="flex flex-wrap gap-2 min-h-[42px] p-2 border rounded-lg bg-background focus-within:ring-2 focus-within:ring-border transition-shadow">
        {tags.map((tag, index) => (
          <Badge
            key={`${tag}-${index}`}
            variant={variant === "danger" ? "destructive" : "secondary"}
            className="flex items-center gap-1 px-2 py-1 text-sm font-normal"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(index)}
              className="hover:bg-muted rounded-full p-0.5 transition-colors"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        <Input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (inputValue.trim()) addTag(inputValue);
          }}
          placeholder={tags.length === 0 ? placeholder : "Adicionar..."}
          className="flex-1 min-w-[120px] border-0 shadow-none focus-visible:ring-0 p-0 h-auto text-sm"
        />
      </div>

      {variant === "danger" && warningText && (
        <div className="flex items-start gap-2 text-xs text-amber-600 bg-amber-50 rounded-md p-2">
          <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
          <span>{warningText}</span>
        </div>
      )}
    </div>
  );
}

export function BusinessProfileMatchingPanel() {
  const [data, setData] = useState<BusinessProfileMatchingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [keywordHints, setKeywordHints] = useState<string[]>([]);
  const [areasOfExpertise, setAreasOfExpertise] = useState<string[]>([]);
  const [avoidedKeywords, setAvoidedKeywords] = useState<string[]>([]);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/radar/business-profile-matching");
      if (!res.ok) throw new Error("Falha ao carregar");
      const json = await res.json();
      setData(json);
      setKeywordHints(json.keywordHints || []);
      setAreasOfExpertise(json.areasOfExpertise || []);
      setAvoidedKeywords(json.avoidedKeywords || []);
    } catch {
      setError("Nao foi possivel carregar a configuracao.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const hasChanges =
    JSON.stringify(keywordHints) !== JSON.stringify(data?.keywordHints) ||
    JSON.stringify(areasOfExpertise) !== JSON.stringify(data?.areasOfExpertise) ||
    JSON.stringify(avoidedKeywords) !== JSON.stringify(data?.avoidedKeywords);

  const handleSave = async (regenerateEmbedding: boolean = false) => {
    if (!hasChanges && !regenerateEmbedding) return;

    setSaving(true);
    setRegenerating(regenerateEmbedding);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints,
          areasOfExpertise,
          avoidedKeywords,
          regenerateEmbedding,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Falha ao salvar");
      }

      const json = await res.json();
      setData(json);
      setSuccess(
        regenerateEmbedding
          ? "Configuracao salva e embedding regenerado."
          : "Configuracao salva com sucesso."
      );

      if (regenerateEmbedding) {
        await fetchProfile();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
      setRegenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="h-32 animate-pulse rounded-lg bg-muted" />
        <div className="h-32 animate-pulse rounded-lg bg-muted" />
        <div className="h-32 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Configuracao de Matching
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Informe o que sua empresa vende e o que voce quer encontrar no Radar.
          </p>
        </div>
        {data?.embeddingLastUpdated && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              Perfil atualizado em{" "}
              {new Date(data.embeddingLastUpdated).toLocaleDateString("pt-BR")}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-lg p-3">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 text-sm text-green-600 bg-green-50 rounded-lg p-3">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <span className="text-muted-foreground">01</span>
            Areas de Atuacao
          </CardTitle>
          <CardDescription>
            Areas de negocio em que sua empresa atua. Usamos isso para melhorar
            suas recomendacoes de oportunidades.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TagInput
            label=""
            description=""
            placeholder="Ex: Tecnologia, Engenharia, Equipamentos hospitalares..."
            tags={areasOfExpertise}
            onChange={setAreasOfExpertise}
            maxTags={50}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <span className="text-muted-foreground">02</span>
            Termos que Quero Encontrar
          </CardTitle>
          <CardDescription>
            Termos que devem aparecer nas oportunidades recomendadas. Exemplo:
            notebook, servidor, scanner.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TagInput
            label=""
            description=""
            placeholder="Ex: notebook, servidor, scanner, switch..."
            tags={keywordHints}
            onChange={setKeywordHints}
            maxTags={100}
          />
        </CardContent>
      </Card>

      <Card className="border-amber-200 bg-amber-50/30">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <span className="text-amber-500">03</span>
            Termos para Evitar
          </CardTitle>
          <CardDescription>
            Oportunidades contendo esses termos receberao <strong>menor
            pontuacao</strong> nas recomendacoes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TagInput
            label=""
            description=""
            placeholder="Ex: treinamento obrigatorio, dedicacao exclusiva..."
            tags={avoidedKeywords}
            onChange={setAvoidedKeywords}
            maxTags={100}
            variant="danger"
            warningText="Oportunidades contendo esses termos podem aparecer com menor
            relevancia nas suas recomendacoes."
          />
        </CardContent>
      </Card>

      <div className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Info className="h-3.5 w-3.5" />
          <span>
            Altera a busca semantica e o score de matching do Radar.
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleSave(true)}
            disabled={saving || regenerating}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${regenerating ? "animate-spin" : ""}`} />
            {regenerating ? "Regenerando..." : "Salvar e Regenerar Perfil"}
          </Button>
          <Button
            size="sm"
            onClick={() => handleSave(false)}
            disabled={saving || regenerating || !hasChanges}
          >
            <Save className="h-4 w-4 mr-2" />
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
