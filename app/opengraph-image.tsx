import { ImageResponse } from "next/og";

export const alt = "LicitaCheck - Inteligência em licitações";
export const size = {
  width: 1200,
  height: 630
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          background: "#07111F",
          color: "#FFFFFF",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          justifyContent: "center",
          padding: 72,
          width: "100%"
        }}
      >
        <div
          style={{
            color: "#FCD34D",
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: 0,
            marginBottom: 28,
            textTransform: "uppercase"
          }}
        >
          LicitaCheck
        </div>
        <div
          style={{
            fontSize: 72,
            fontWeight: 800,
            lineHeight: 1.05,
            maxWidth: 960,
            textAlign: "center"
          }}
        >
          Busca, análise e organização de licitações
        </div>
        <div
          style={{
            color: "#D6DEE8",
            fontSize: 30,
            lineHeight: 1.35,
            marginTop: 30,
            maxWidth: 900,
            textAlign: "center"
          }}
        >
          Avalie editais, habilitação, oportunidades e propostas com mais segurança.
        </div>
      </div>
    ),
    size
  );
}
