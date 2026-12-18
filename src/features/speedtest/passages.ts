export type Options4 = [string, string, string, string];

export interface PassageQuestion {
  prompt: string;
  options: Options4;
  answer: 0 | 1 | 2 | 3;
}

export interface Passage {
  id: string;
  title: string;
  text: string;
  questions: PassageQuestion[];
}

function q(prompt: string, options: Options4, answer: 0 | 1 | 2 | 3): PassageQuestion {
  return { prompt, options, answer };
}

// All passages are original, with invented people and places, so answers cannot be guessed.
export const PASSAGES: readonly Passage[] = [
  {
    id: "lantern-bakery",
    title: "The Lantern Bakery",
    text: [
      "Odalys Penhallow opened the Lantern Bakery every morning at four, long before the fishing boats left the harbour of Tarn Quay. She had inherited the shop from her uncle Brannock, who had taught her one rule: never sell bread that is less than three hours old. The rule cost her money in summer, when tourists wanted loaves at dawn, but she kept it anyway.",
      "One rainy Tuesday in March, a boy named Fenwick came in carrying a cracked clay jar. He explained that his grandmother had baked with the same sourdough starter for sixty years, and that the jar had broken on the road. Only a spoonful of the grey paste remained. Odalys fetched a clean copper bowl, mixed the spoonful with rye flour and warm water, and told him to feed it twice a day.",
      'Nine days later, Fenwick returned with a loaf so dark and sour that Odalys laughed. It was nothing like her own pale loaves. She bought the whole batch of six, paid him in coins from the till, and hung a small sign above the counter: "Starter from the Fenwick family, since before the lighthouse." The sign is still there, though the lighthouse was never actually built.',
    ].join("\n\n"),
    questions: [
      q("Who taught Odalys her one rule about bread?", ["Fenwick", "Her grandmother", "A harbour captain", "Her uncle Brannock"], 3),
      q("What was left in Fenwick's broken jar?", ["Rye flour", "A spoonful of grey starter paste", "Warm water", "Six small loaves"], 1),
      q("How often was Fenwick told to feed the starter?", ["Twice a day", "Once a week", "Every third day", "Only in March"], 0),
      q("How many days passed before Fenwick came back with a loaf?", ["Three", "Six", "Nine", "Sixty"], 2),
      q("What is the passage mainly about?", ["A baker closing her shop", "A baker helping a boy save a family starter", "A lighthouse being built", "A summer rush of tourists"], 1),
    ],
  },
  {
    id: "salt-roads",
    title: "The Salt Roads of Dunmarrow",
    text: [
      "The town of Dunmarrow began as a cluster of huts beside a brine spring in the year 1412. Its founder, a widow named Ysolde Karrick, noticed that travellers paid well for salt but rarely stayed to make it. She built a long stone shed with iron pans, hired twelve local families, and sold salt in sealed barrels stamped with a gull. Within a few seasons, her barrels were known in every market along the river.",
      "By 1480, three roads met at Dunmarrow, and merchants began calling them the Salt Roads. The northern road carried barrels to the mountain villages, where meat was preserved for winter. The eastern road led to the port of Velm. The western road was the shortest, but it crossed a marsh and flooded every spring, so carts used it only between June and September.",
      "The town's fortunes changed in 1731, when a cheaper mineral salt was discovered far to the south. Within a decade, eight of the ten pans went cold. Instead of leaving, the people turned the empty shed into a market hall, and today Dunmarrow is known for a cheese fair held each October. The gull stamp survives as the emblem on the town hall door.",
    ].join("\n\n"),
    questions: [
      q("Who founded Dunmarrow?", ["A merchant from Velm", "Ysolde Karrick", "Twelve local families", "A mountain farmer"], 1),
      q("What was stamped on the salt barrels?", ["A gull", "A pan", "A mountain", "A key"], 0),
      q("Which road flooded every spring?", ["The northern road", "The eastern road", "The western road", "The southern road"], 2),
      q("What hurt the town's salt trade in 1731?", ["A flood", "A fire", "A war with Velm", "A cheaper salt found far to the south"], 3),
      q("What is the passage mainly about?", ["A plan to drain a marsh", "The life of one widow", "How a salt town became a cheese-fair town", "How to preserve meat"], 2),
    ],
  },
  {
    id: "moth-clock",
    title: "Dr. Oroszlan and the Moth Clock",
    text: [
      "Dr. Ilsabet Oroszlan spent most of her career studying a small grey moth called the lantern miller, which lives only in the cedar valleys of Karsk. In 1957 she noticed that the moths emerged from their cocoons at almost exactly the same minute each evening, even in a dark cellar with no windows. Others thought the moths were sensing faint changes in air pressure.",
      "Oroszlan disagreed. She moved two hundred cocoons into a sealed room lit by a dim red lamp, and kept the temperature fixed at eleven degrees. For forty nights the moths still emerged on schedule, give or take four minutes. She concluded that the insects carried an internal timer, which she called the moth clock. The result surprised even her, because she had expected the moths to drift by an hour or more without any outside signal.",
      "The idea met resistance at first. A rival named Pell Havrick argued that her thermometers were faulty. So Oroszlan invited him to bring his own instruments, and his readings matched hers. Havrick later became her closest collaborator, and the two published nine papers together. Today the moth clock is taught to first-year students, though the original sealed room is now a storage cupboard.",
    ].join("\n\n"),
    questions: [
      q("Where does the lantern miller live?", ["Coastal marshes", "Mountain caves", "The cedar valleys of Karsk", "Cellars in Havrick"], 2),
      q("How many cocoons did Oroszlan move into the sealed room?", ["Forty", "Two hundred", "Eleven", "Nine"], 1),
      q("At what temperature was the sealed room kept?", ["Eleven degrees", "Four degrees", "Forty degrees", "Nine degrees"], 0),
      q("Who claimed her thermometers were faulty?", ["Ilsabet Oroszlan", "Pell Havrick", "A first-year student", "A cellar owner"], 1),
      q("What is the passage mainly about?", ["A guide to keeping moths as pets", "A feud that ended a career", "How to build a dark cellar", "A scientist showing that moths keep an internal timer"], 3),
    ],
  },
  {
    id: "night-train",
    title: "Night Train to Vesperine",
    text: [
      "The overnight train to Vesperine leaves Calder Junction at 9:40 each evening and arrives, if the weather is kind, at 6:15 the next morning. I took it in October with a single bag, a thermos of barley tea, and no plan beyond a hostel booked on Quillan Street. I had not slept well for a week, and the rocking of the carriage seemed like exactly the cure I needed. The carriage was nearly empty except for an elderly beekeeper who was carrying three hives to a conference.",
      "Around midnight the train climbed into the Hollis Pass, where the track runs along a ledge above a frozen reservoir. The beekeeper, whose name was Tomasz, woke me to point out the lights of a village called Ember Hollow, which is reachable only by cable car. He said the villagers brew a pepper liqueur there that tastes like warm smoke.",
      "We reached Vesperine forty minutes late because of fog. The station clock had stopped years ago at ten past four, and nobody seemed to mind. Tomasz shook my hand, gave me a small jar of honey, and disappeared into a taxi with his hives. The hostel on Quillan Street turned out to have no hot water, but the honey made up for it.",
    ].join("\n\n"),
    questions: [
      q("When does the train leave Calder Junction?", ["6:15 each morning", "9:40 each evening", "Ten past four", "Midnight"], 1),
      q("What was Tomasz carrying?", ["A cable car ticket", "Barley tea", "Pepper liqueur", "Three beehives"], 3),
      q("How can Ember Hollow be reached?", ["By cable car", "By boat", "By the Hollis Pass road", "By train"], 0),
      q("Why did the train arrive late?", ["A frozen reservoir", "A broken clock", "Fog", "A taxi strike"], 2),
      q("What is the passage mainly about?", ["A night journey and a friendly meeting", "How to brew liqueur", "The history of station clocks", "A complaint about a hostel"], 0),
    ],
  },
  {
    id: "borrowed-ladder",
    title: "The Borrowed Ladder",
    text: [
      "Marguerite Voss had lived next to the Okonkwo-Reyes family for six years without ever borrowing so much as a cup of sugar. So when a storm tore a gutter from her roof in November, she stood in her garden for ten minutes, staring at the ladder leaning against their shed, before she finally knocked on their door.",
      "Ifeoma Okonkwo answered with flour on her sleeves. She said the ladder was Marguerite's to use whenever she liked, and then, without being asked, she sent her teenage son Dario to hold it steady. Dario, who was fifteen and mostly interested in his guitar, held the ladder for an hour while Marguerite fixed the gutter with brass screws and a great deal of muttering. The wind had dropped by then, and a thin winter sun was trying to break through the clouds.",
      "As thanks, Marguerite baked a lemon cake, which she had not made since her husband died. Ifeoma ate two slices standing at the counter and asked for the recipe. Marguerite hesitated, then wrote it on the back of an electricity bill. By Christmas, the two families shared a Sunday dinner every second week, and the ladder stayed leaning against the fence between their gardens.",
    ].join("\n\n"),
    questions: [
      q("How long had Marguerite lived next to the family?", ["Two years", "Fifteen years", "Six years", "Ten minutes"], 2),
      q("What damaged Marguerite's roof?", ["A fallen tree", "A flood", "Heavy snow", "A storm that tore off a gutter"], 3),
      q("Who held the ladder steady?", ["Dario", "Ifeoma", "Marguerite", "Her husband"], 0),
      q("What did Marguerite bake as thanks?", ["Apple pie", "A lemon cake", "Ginger biscuits", "Rye bread"], 1),
      q("What is the passage mainly about?", ["A storm that wrecks a town", "A boy learning the guitar", "A borrowed ladder that starts a friendship", "A widow selling her house"], 2),
    ],
  },
  {
    id: "glass-orchard",
    title: "The Glass Orchard of Pellamy Island",
    text: [
      "On Pellamy Island, off the southern coast, grows an orchard of pear trees planted in 1893 by a retired lighthouse keeper named Osgood Treble. The island has almost no fresh water, so Treble collected rain from the roof of his cottage in nineteen large barrels and carried it to the trees by hand every evening. His knees ached by the end of each summer, but he never missed a single day.",
      "His neighbours thought the project was foolish, until the first harvest in 1899. The pears were small and green, but exceptionally sweet, and they were sold by the dozen in crates lined with seaweed to keep them cool on the ferry. Treble named the variety \"Glass Pears\" because their skin turns see-through in late autumn, showing the seeds inside.",
      "Treble died in 1931, and the orchard was neglected for decades. In 1977 a group of schoolchildren from the mainland, led by a teacher named Rhoswen Dack, cleared the brambles and found that eleven trees were still alive. They have since grafted cuttings onto new roots, and the orchard now holds sixty trees. Visitors may pick pears on the last Saturday of October, but only if they bring their own basket.",
    ].join("\n\n"),
    questions: [
      q("Who planted the orchard?", ["Rhoswen Dack", "A ferry captain", "Osgood Treble", "A group of schoolchildren"], 2),
      q("How did Treble water his trees?", ["He carried rainwater from barrels by hand", "He dug a deep well", "He laid a long pipe", "He brought water by ferry"], 0),
      q("Why are they called Glass Pears?", ["They grow inside glasshouses", "Their skin turns see-through in late autumn", "They are sold in glass jars", "They taste like sugar"], 1),
      q("How many trees were still alive in 1977?", ["Eleven", "Nineteen", "Sixty", "Ninety-three"], 0),
      q("What is the passage mainly about?", ["A ferry timetable", "A teacher's career", "How to grow pears at home", "An island orchard that was planted, neglected and revived"], 3),
    ],
  },
  {
    id: "orrin-tramway",
    title: "The Tramway of Orrin Falls",
    text: [
      "The tramway of Orrin Falls opened on a windy morning in May 1908, carrying one hundred and twelve passengers from the harbour to the upper town. The line was only two miles long, but it climbed a hill so steep that the cars were pulled by a thick cable winding around a steam-driven drum, rather than by horses or engines. Crowds lined the whole route, and a brass band played on the platform until the first car had disappeared from view.",
      "For forty years the tramway ran without a serious accident. Its chief engineer, a quiet man called Lorcan Beech, inspected every metre of cable on Sunday afternoons and kept a notebook recording the thickness of each strand. Children rode it free on their birthdays, and a local baker sold hot rolls at the top station for a penny.",
      "The end came gradually. After the war, a paved road was cut around the hill, and buses began to carry people up in eleven minutes, half the time of the tramway. Ticket sales dropped by two thirds. The tramway made its final journey in 1953, with Beech, then eighty years old, ringing the bell. The drum house is now a small museum, open on weekends.",
    ].join("\n\n"),
    questions: [
      q("In what year did the tramway open?", ["1899", "1953", "1908", "1931"], 2),
      q("What pulled the tramway cars up the hill?", ["Horses", "A cable wound on a steam-driven drum", "Electric motors in each car", "Diesel engines"], 1),
      q("What did Lorcan Beech do on Sunday afternoons?", ["Sold hot rolls", "Rang the bell", "Inspected every metre of cable", "Rode for free"], 2),
      q("How long did the buses take to climb the hill?", ["Twenty-two minutes", "Five minutes", "Forty minutes", "Eleven minutes"], 3),
      q("What is the passage mainly about?", ["A guide to cable engineering", "How a hill tramway ran and why it closed", "A baker's life story", "A plan to build a road"], 1),
    ],
  },
  {
    id: "quiet-hours",
    title: "Quiet Hours at the Harlow Library",
    text: [
      "Every Thursday at seven, the Harlow Library turned off its lights for one hour and lit forty candles. The idea belonged to the head librarian, Wendeline Aske, who had noticed that readers often fell asleep over their books on dark winter evenings and wished the library could feel like a cosy room rather than an office. She had read that soft light helps people slow down, and she wanted to see whether the same was true in a quiet building full of books.",
      "At first, only four people came. They were a retired postman, two students, and a woman who knitted scarves in complete silence. But word spread, and by February the room was full. Wendeline set one rule: no phones, and no talking above a whisper. She also placed a jar of pencils on each table, because several visitors had started writing short letters to friends.",
      "One evening a candle tipped over and singed a corner of a map. Nobody was hurt, and the fire was out in seconds, but the council demanded that the candles be replaced with electric lanterns. Wendeline agreed, though she insisted on buying lanterns that flicker. The visitors said they could hardly tell the difference, and the Thursday hour continues to be the library's busiest.",
    ].join("\n\n"),
    questions: [
      q("When is the candlelit hour held?", ["Tuesday at nine", "Thursday at seven", "Sunday at noon", "Friday at six"], 1),
      q("How many candles were lit?", ["Fourteen", "Four", "Seventy", "Forty"], 3),
      q("Who was among the first four visitors?", ["A retired postman", "A council officer", "A mapmaker", "A child"], 0),
      q("Why were the candles replaced?", ["Visitors complained of smoke", "A candle singed a map and the council objected", "The library ran out of candles", "Wendeline moved away"], 1),
      q("What is the passage mainly about?", ["A fire that destroyed a library", "A postman's hobby", "A candlelit reading hour that became popular", "A council election"], 2),
    ],
  },
  {
    id: "wind-cartographer",
    title: "The Wind Chart of Sallow Bay",
    text: [
      "In 1822 a sailmaker named Tavish Ormerod grew tired of ships arriving late at the port of Sallow Bay and decided to chart the winds himself. He climbed the same hill every morning for eleven years, carrying a brass vane, a pocket watch, and a notebook, and recorded the direction and strength of the breeze at sunrise. On cold mornings his fingers grew so stiff that his handwriting was almost impossible to read.",
      "His neighbours found the habit odd, but Ormerod noticed patterns. Winds from the north-west, he found, were nearly always followed by rain within a day, while a calm dawn in autumn often meant a gale three days later. He drew his findings as curving arrows on a large sheet of linen, and sold copies to captains for two shillings each.",
      "Ormerod's chart was not perfect. It failed completely during the unusual summer of 1829, when the wind changed direction almost every hour. Still, shipowners reported that captains who carried the chart saved an average of two days on the voyage to Corrin. After his death, the hill was renamed Ormerod's Seat, and a bench engraved with a small arrow stands at the top.",
    ].join("\n\n"),
    questions: [
      q("What was Tavish Ormerod's trade?", ["Ship's captain", "Shipowner", "Sailmaker", "Baker"], 2),
      q("For how many years did he climb the hill?", ["Two", "Eleven", "Twenty", "Eighteen"], 1),
      q("What usually followed a north-west wind?", ["A gale in three days", "A calm morning", "Fog", "Rain within a day"], 3),
      q("In which summer did the chart fail?", ["1822", "1829", "1833", "1840"], 1),
      q("What is the passage mainly about?", ["A sailmaker's wind charts and how they helped sailors", "A voyage to Corrin", "The design of a brass vane", "A hill that was sold"], 0),
    ],
  },
  {
    id: "silent-bell",
    title: "The Little Brass Bell",
    text: [
      "Mina Achterberg worked as a night-shift nurse and took the 5:52 tram home every morning. For months she had noticed the same man sitting by the rear door, an older gentleman in a green scarf who carried a small cardboard box on his lap and never looked at his phone. She wondered what was inside it, but she was too shy to ask.",
      "One frosty Monday the tram braked suddenly, and the box slid onto the floor. The lid popped open, and a tiny brass bell rolled out and chimed along the aisle. Mina picked it up and held it out. The man smiled and explained that he repaired antique clocks, and that the bell belonged to a cuckoo clock he was returning to a customer in the harbour district.",
      "Over the next week they talked a little each morning. He taught her to recognise the sound of a properly oiled mechanism, and she taught him how to check a pulse. On Friday he did not appear. Mina felt oddly worried until Saturday, when he sent her a postcard with a drawing of a bell and four words: \"Running late. Back Monday.\"",
    ].join("\n\n"),
    questions: [
      q("Which tram did Mina take home?", ["The 6:25", "The 5:52", "The 5:25", "The 6:52"], 1),
      q("What colour was the man's scarf?", ["Grey", "Red", "Blue", "Green"], 3),
      q("What fell out of the box?", ["A brass bell", "A pocket watch", "A key", "A postcard"], 0),
      q("What did Mina teach the man?", ["To repair clocks", "How to check a pulse", "To ride the tram", "To oil a bell"], 1),
      q("What is the passage mainly about?", ["A nurse changing jobs", "A broken tram", "Two commuters becoming friends after a small accident", "A stolen clock"], 2),
    ],
  },
  {
    id: "kelmar-bridges",
    title: "The Rope Bridges of Kelmar",
    text: [
      "High in the Kelmar mountains, eleven villages are linked by rope bridges woven from a tough grass called sibre. Each bridge is rebuilt every June, because sibre weakens after a year of sun and snow. The work takes three days and involves nearly everyone in the valley, from teenagers who carry bundles to elders who direct the knotting. Children are given the simple task of sorting the long green strands by thickness, and they take it very seriously.",
      "The master of the rebuilding is chosen by a curious test. Candidates must cross the old bridge blindfolded, counting their steps aloud, and then say how many steps they took when the blindfold is removed. The winner in 2019 was a goat farmer named Pia Strand, who counted four hundred and six steps and was off by only one.",
      "Engineers from the lowlands have offered to replace the grass bridges with steel ones. The villagers have politely refused. They argue that the yearly rebuilding is what keeps the eleven villages talking to one another, and that a bridge nobody has to repair is a bridge nobody visits. The steel engineers returned home with a gift of dried apricots.",
    ].join("\n\n"),
    questions: [
      q("How many villages do the bridges link?", ["Three", "Four hundred", "Eleven", "Nineteen"], 2),
      q("When are the bridges rebuilt?", ["March", "June", "October", "December"], 1),
      q("How is the master of the rebuilding chosen?", ["By a vote", "By age", "By a race", "By crossing blindfolded while counting steps"], 3),
      q("Who won the test in 2019?", ["Pia Strand", "A teenager", "A lowland engineer", "An elder"], 0),
      q("What is the passage mainly about?", ["A plan to build steel bridges", "Villagers who keep rebuilding grass bridges by choice", "A goat farmer's life", "How sibre grass is grown"], 1),
    ],
  },
  {
    id: "pigeon-race",
    title: "The Pigeon Race of Abbot's Cross",
    text: [
      "Each April, the village of Abbot's Cross holds a pigeon race that begins forty miles away at a quarry called Rusk End. Roughly ninety birds are released at dawn, and the first to land on the church roof wins a silver whistle. The race has been run without a break since 1946, except for one year when the quarry was flooded. On race morning, families bring folding chairs to the green and bet small amounts of pocket money on their favourites.",
      "Last year's winner was a grey hen named Pepper, owned by a ten-year-old girl, Calla Inkster. Pepper covered the distance in thirty-one minutes, which is faster than any bird in a decade. Calla's grandfather had trained the pigeon by releasing her a little farther from home every weekend, starting at one mile and finishing at thirty-five.",
      "Some villagers wondered whether the win was a fluke. The following week, Calla tested Pepper again by taking her to a farm fifty miles away on the opposite side of the valley. The hen returned in forty-four minutes. The mayor, who had been sceptical, offered to build her a new loft, and Calla accepted on condition that it have a window facing the church.",
    ].join("\n\n"),
    questions: [
      q("Where does the race begin?", ["The church roof", "A farm", "A quarry called Rusk End", "A harbour"], 2),
      q("What does the winning bird receive?", ["A silver whistle", "A gold cup", "A ribbon", "A new loft"], 0),
      q("Who owns Pepper?", ["The mayor", "Her grandfather", "A farmer", "Calla Inkster"], 3),
      q("How long did Pepper take on the fifty-mile flight?", ["Thirty-one minutes", "Forty-four minutes", "Sixty minutes", "Twelve minutes"], 1),
      q("What is the passage mainly about?", ["A quarry that flooded", "A mayor's election", "A young girl's pigeon proving its speed", "A pigeon food recipe"], 2),
    ],
  },
];
