/**
 * Short programs to start from, each showing one idea. The page lists them beside the program
 * field: a click fills it in and plays it. The longer ones, with a request, are sources (samples.ts).
 */
export interface ProgramExample {
  description: string;
  program: string;
  title: string;
}

export const PROGRAM_EXAMPLES: ProgramExample[] = [
  {
    description: "The smallest layout, with markdown in the text.",
    program: `root = Stack([card])
card = Card("Hello", [text])
text = TextContent("This card comes from **three lines** of [OpenUI](https://www.openui.com) Lang.")`,
    title: "A card with text",
  },
  {
    description: "Values side by side, each with its change.",
    program: `root = Stack([stats])
stats = Row([visitors, signups, bounce])
visitors = Stat("Visitors", "8,420", "+12%", "up")
signups = Stat("Sign-ups", "312", "+4%", "up")
bounce = Stat("Bounce rate", "38%", "-3%", "down")`,
    title: "Stats in a row",
  },
  {
    description: "Columns, rows and a caption, inside a card.",
    program: `root = Stack([card])
card = Card("Project hours", [hours])
hours = Table(["Project", "Team", "Status", "Planned", "Booked"], [
  ["Website redesign", "Design", "On track", 120, 112],
  ["Onboarding emails", "Marketing", "Done", 24, 22],
  ["Move the customer archive to the new storage", "Platform", "Waiting for a supplier", 160, 48],
  ["Search", "Product", "Over budget", 80, 97],
  ["Accessibility review of the checkout", "Design and Support", "On track", 40, 31],
  ["API docs", "Platform", "Not started", 16, 0]
], "Hours booked until the end of last month.")`,
    title: "A table",
  },
  {
    description: "Two series, with a legend and a value for each bar.",
    program: `root = Stack([card])
card = Card("Museum visitors", [visitors], "Weekdays against weekends, last month.")
visitors = BarChart(["Paintings", "Sculpture", "Photography", "Design"], [
  {name: "Weekdays", values: [2150, 980, 1240, 760]},
  {name: "Weekends", values: [1890, 1120, 1610, 840]}
])`,
    title: "A bar chart",
  },
  {
    description: "A $variable that a field sets and a text shows.",
    program: `root = Stack([card])
$city = ""
card = Card("Where to?", [field, answer])
field = Input("city", "City", "Ghent", "text", {}, $city)
answer = TextContent("Next stop: " + ($city ? $city : "**somewhere nice**") + ".")`,
    title: "Text that follows a field",
  },
  {
    description: "Rules checked when you send it, and a button that clears it.",
    program: `root = Stack([card])
$name = ""
$email = ""
$size = ""
$count = ""
card = Card("Join the list", [form])
form = Form("join", [name, email, size, $size == "Other..." ? count : null], [send, clear])
name = Input("name", "Name", "Ada", "text", {required: true}, $name)
email = Input("email", "Email", "ada@example.com", "email", {required: true, email: true}, $email)
size = Select("size", "Team size", ["1-10", "11-50", "51-200", "Other..."], "Pick one", {}, $size)
count = Input("count", "Number of people", "250", "number", {required: true, numeric: true, min: 1}, $count)
send = Button("Join", @ToAssistant("Add me to the list"), "primary")
clear = Button("Clear", Action([@Reset($name, $email, $size, $count)]), "outline")`,
    title: "A form with validation",
  },
];
