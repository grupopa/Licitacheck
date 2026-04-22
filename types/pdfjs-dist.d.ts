declare module "pdfjs-dist/legacy/build/pdf.mjs" {
  export const GlobalWorkerOptions: {
    workerSrc?: string;
  };

  export function getDocument(parameters: Record<string, unknown>): {
    promise: Promise<{
      numPages: number;
      getPage(pageNumber: number): Promise<{
        getTextContent(parameters?: Record<string, unknown>): Promise<{
          items: Array<{
            str?: string;
            transform?: number[];
            width?: number;
            height?: number;
            hasEOL?: boolean;
          }>;
        }>;
        getViewport(parameters: Record<string, unknown>): {
          width: number;
          height: number;
        };
        render(parameters: Record<string, unknown>): {
          promise: Promise<void>;
        };
        cleanup?(): void;
      }>;
      destroy?(): Promise<void>;
    }>;
  };
}
