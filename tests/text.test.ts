import { describe, expect, it } from "vitest";

import { decodeHtmlEntities, stripHtmlToText } from "@/lib/text";

describe("text helpers", () => {
  it("decodes common HTML entities", () => {
    expect(decodeHtmlEntities("Mouse&nbsp;sem&nbsp;fio &amp; receptor")).toBe(
      "Mouse sem fio & receptor"
    );
  });

  it("strips HTML tags from procurement item descriptions", () => {
    expect(
      stripHtmlToText(
        'NOTEBOOK WORK <p><span style="font-size: 8pt;">&nbsp;</span></p>'
      )
    ).toBe("NOTEBOOK WORK");
    expect(stripHtmlToText("MOUSE <p>Sem fio</p>")).toBe("MOUSE Sem fio");
  });
});
