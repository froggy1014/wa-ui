import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FlowScreen, type FlowDefinition } from "@/components/ui/whatsapp/flow-screen";

const meta: Meta<typeof FlowScreen> = {
  title: "WhatsApp/Flow Screen",
  component: FlowScreen,
};
export default meta;
type Story = StoryObj<typeof FlowScreen>;

const flow: FlowDefinition = {
  version: "7.3",
  screens: [
    {
      id: "BOOKING",
      title: "Book a table",
      layout: {
        type: "SingleColumnLayout",
        children: [
          { type: "TextSubheading", text: "When should we expect you?" },
          { type: "DatePicker", name: "date", label: "Date", required: true },
          {
            type: "Dropdown", name: "time", label: "Time", required: true,
            "data-source": [{ id: "18", title: "6:00 PM" }, { id: "19", title: "7:00 PM" }],
          },
          {
            type: "RadioButtonsGroup", name: "seat", label: "Seating", required: true,
            "data-source": [{ id: "in", title: "Indoor" }, { id: "out", title: "Terrace" }],
          },
          { type: "Footer", label: "Continue", "on-click-action": { name: "navigate", next: { type: "screen", name: "CONTACT" }, payload: {} } },
        ],
      },
    },
    {
      id: "CONTACT",
      title: "Your details",
      terminal: true,
      layout: {
        type: "SingleColumnLayout",
        children: [
          { type: "TextInput", name: "name", label: "Name", required: true },
          { type: "TextArea", name: "notes", label: "Notes" },
          {
            type: "Footer", label: "Book table",
            "on-click-action": {
              name: "complete",
              payload: { date: "${screen.BOOKING.form.date}", time: "${screen.BOOKING.form.time}", name: "${form.name}" },
            },
          },
        ],
      },
    },
  ],
};

export const Booking: Story = {
  args: { flow, businessName: "Luma Bistro" },
};
