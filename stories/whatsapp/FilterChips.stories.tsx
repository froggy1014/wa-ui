import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { FilterChips } from "@/components/ui/whatsapp/filter-chips";

const meta: Meta<typeof FilterChips> = {
  title: "WhatsApp/FilterChips",
  component: FilterChips,
};
export default meta;

type Story = StoryObj<typeof FilterChips>;

export const Default: Story = {
  render: function Render() {
    const [value, setValue] = useState("all");
    return (
      <FilterChips
        aria-label="Filter chats"
        value={value}
        onValueChange={setValue}
        items={[
          { value: "all", label: "All" },
          { value: "unread", label: "Unread", count: 4 },
          { value: "groups", label: "Groups" },
        ]}
      />
    );
  },
};
