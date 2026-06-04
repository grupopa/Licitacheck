declare module "adm-zip" {
  export default class AdmZip {
    addFile(name: string, data: Buffer): void;
    toBuffer(): Buffer;
  }
}
