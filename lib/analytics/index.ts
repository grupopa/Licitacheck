/**
 * Analytics Service - API Pública
 * Usar em componentes React e serviços
 */

export * from "./analytics-types";
export * from "./analytics-events";
export * from "./posthog-client";

/**
 * Exemplo de uso em componente React:
 *
 * ```tsx
 * import {
 *   trackScoreViewed,
 *   trackFilterApplied,
 *   trackActionTaken,
 * } from "@/lib/analytics";
 *
 * function OportunidadeCard({ oportunidade }) {
 *   const [startTime] = useState(Date.now());
 *
 *   useEffect(() => {
 *     if (score) {
 *       trackScoreViewed(score.value, score.risco, score.fatores, oportunidade.id);
 *     }
 *   }, [score]);
 *
 *   const handleAddToPipeline = () => {
 *     const timeToAction = Date.now() - startTime;
 *     trackActionTaken("pipeline_added", timeToAction, oportunidade.id);
 *     // ... sua lógica
 *   };
 *
 *   return <button onClick={handleAddToPipeline}>Adicionar ao Pipeline</button>;
 * }
 * ```
 */