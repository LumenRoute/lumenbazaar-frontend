import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ExpandableText, InvisibleCharacterNotice } from "./expandable-text";

describe("ExpandableText", () => {
  it("renders short values without a toggle", () => {
    render(<ExpandableText label="name" limit={10} value="Short" />);
    expect(screen.getByText("Short")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("expands and collapses a long unbroken value with an accessible toggle", () => {
    const value = `${"A".repeat(40)}${"B".repeat(40)}`;
    render(<ExpandableText as="h2" label="resource name" limit={40} value={value} />);

    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent(`${"A".repeat(40)}…`);
    expect(heading).not.toHaveTextContent("B");

    const toggle = screen.getByRole("button", { name: "Show full resource name (80 characters)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", heading.id);

    fireEvent.click(toggle);
    expect(heading).toHaveTextContent(value);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Show less of resource name (80 characters)");

    fireEvent.click(toggle);
    expect(heading).not.toHaveTextContent("B");
  });

  it("keeps Unicode sequences whole when shortened", () => {
    render(<ExpandableText label="name" limit={2} value={"🇳🇬🇬🇭🇰🇪"} />);
    expect(screen.getByText("🇳🇬🇬🇭", { exact: false })).toBeInTheDocument();
  });
});

describe("InvisibleCharacterNotice", () => {
  it("names invisible characters in a value", () => {
    render(<InvisibleCharacterNotice label="Pay to" value={"G\u200bABC"} />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Pay to contains invisible characters: U+200B ZERO WIDTH SPACE."
    );
  });

  it("renders nothing for clean values", () => {
    const { container } = render(<InvisibleCharacterNotice label="Pay to" value="GABC" />);
    expect(container).toBeEmptyDOMElement();
  });
});
