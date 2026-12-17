import { useState } from "react";
import { EVA_MENTION_ITEM, type MentionItem } from "@eva/shared";
import { MentionEditor, MentionText } from "@/lib/components/mentions";

const DEMO_ITEMS: MentionItem[] = [
  { id: "demo_person_ada_000000", label: "Ada Lovelace", badge: "Person" },
  EVA_MENTION_ITEM,
  {
    id: "demo_task_64_0000000000",
    label: "Fix login redirect",
    badge: "Quick task",
    kind: "quickTask",
    numId: 64,
  },
  {
    id: "demo_doc_64_00000000000",
    label: "Onboarding spec",
    badge: "Document",
    kind: "document",
    numId: 64,
  },
  {
    id: "demo_session_7_00000000",
    label: "Pricing page #64 copy",
    badge: "Session",
    kind: "session",
    numId: 7,
  },
];

const DEMO_SENT =
  "Ask @[Ada Lovelace](demo_person_ada_000000) about #[Fix login redirect](demo_task_64_0000000000). Old chip: @[Onboarding spec](demo_doc_64_00000000000)";

/** The composer's `#` picker and sent `#` chips, with fake rows only. */
export function HashPickerPreview() {
  const [value, setValue] = useState("Look at #64");
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 p-10">
      <div
        data-mention-popup-anchor
        className="mt-80 rounded-field border border-border p-4"
      >
        <MentionEditor
          value={value}
          onValueChange={setValue}
          items={DEMO_ITEMS}
          popupLayout="panel"
          placeholder="Ask Eva anything..."
        />
      </div>
      <MentionText text={DEMO_SENT} />
    </div>
  );
}
