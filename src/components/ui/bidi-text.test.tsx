import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DetailField } from "@/components/resources/detail-field";
import { ResourceCard } from "@/components/resources/resource-card";
import { ResourceDetailSummary } from "@/components/resources/resource-detail-summary";
import { demoResources, demoSellers } from "@/fixtures/lumenbazaar";

import { BidiText } from "./bidi-text";

const RLO = "\u202e";
const PDI = "\u2069";
const resource = demoResources[0]!;
const seller = demoSellers[0]!;

function isolated(text: string) {
  return screen.getByText(text, { selector: "bdi" });
}

describe("bidirectional isolation of seller metadata", () => {
  it("isolates a mixed-direction name from the trusted type label", () => {
    const name = "خدمة Weather الطقس";
    render(<ResourceCard resource={{ ...resource, name }} seller={seller} />);

    const text = isolated(name);
    expect(text.parentElement).toBe(screen.getByRole("heading", { level: 2 }));
    expect(text).not.toHaveTextContent(resource.type, { normalizeWhitespace: false });
  });

  it("does not let controls in a card escape the isolated element", () => {
    const { container } = render(
      <ResourceCard
        resource={{ ...resource, name: `Weather${PDI}${RLO}ytefas` }}
        seller={{ ...seller, domain: `shop${RLO}.example` }}
      />
    );

    expect(isolated("Weatherytefas")).toBeInTheDocument();
    expect(isolated("shop.example")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/);
  });

  it("shows hidden controls in names and URLs on the detail view", () => {
    const url = `https://api.example/${RLO}cexe`;
    render(
      <ResourceDetailSummary
        receipts={[]}
        resource={{ ...resource, name: `Pay${RLO}load`, url }}
        seller={seller}
        source="demo"
      />
    );

    expect(isolated("Pay[U+202E]load")).toBeInTheDocument();
    expect(isolated("https://api.example/[U+202E]cexe")).toBeInTheDocument();
    expect(
      screen.getByText("Endpoint URL contains hidden text-direction controls: U+202E RLO.")
    ).toBeInTheDocument();
  });

  it("warns beside the copy action when a value has hidden controls", () => {
    render(
      <dl>
        <DetailField field={{ id: "memo", label: "Memo", value: `abc${RLO}def` }} />
      </dl>
    );

    expect(screen.getByText("abc[U+202E]def")).toHaveAttribute("dir", "auto");
    expect(screen.getByRole("note")).toHaveTextContent("U+202E RLO");
  });

  it("leaves ordinary right-to-left text exactly as stored", () => {
    const text = "\u200fשירות מזג אוויר!\u200f";
    const { container } = render(<BidiText>{text}</BidiText>);

    expect(container.textContent).toBe(text);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
