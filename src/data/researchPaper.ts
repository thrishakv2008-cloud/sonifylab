export interface FeatureDetail {
  number: string;
  name: string;
  whatItDoes: string;
  howItWorksSimply: string;
  example: string;
}

export interface ProConItem {
  title: string;
  explanation: string;
  fixOrNote?: string;
}

export interface WhenRow {
  situation: string;
  whoIsAffected: string;
  whatGoesWrongToday: string;
  howSonifyLabHelps: string;
}

export const RESEARCH_META = {
  author: 'THRISHA K V',
  documentType: 'Prototype Research Paper & Product Blueprint',
  event: 'Silicon Valley Buildathon · December 2026',
  title: 'SonifyLab: Hearing Science and Math Graphs Through Sound',
  subtitle:
    'A 100% Free Web Prototype That Turns Physics, Chemistry, Biology, Economics, and Math Graphs Into Stereo Sound, Spoken Explanations, and Clickable Key Points for Blind and Low-Vision Students',
  shortSummary:
    'Millions of blind and low-vision students can read normal text using screen-reading software, but get completely stuck whenever a textbook, teacher, or exam shows a graph or chart. Screen readers simply say "image" and skip the picture. SonifyLab fixes this for free inside any normal web browser. It turns any graph—from a Physics Velocity-vs-Time curve to a Chemistry titration curve or a Math equation—into stereo sound (left-to-right ear movement and low-to-high musical notes), reads out important turning points, and includes a Graph Insights & Key Points box that explains in plain words how the graph goes up, stays flat, drops, and hits peaks or valleys.',
};

export const WHEN_AND_WHO_TABLE: WhenRow[] = [
  {
    situation: 'During Science & Math Lectures',
    whoIsAffected: 'Blind & low-vision school and college students',
    whatGoesWrongToday:
      'Teachers draw curves on a board or slide and say "look at how fast this rises here," leaving students unable to picture the shape.',
    howSonifyLabHelps:
      'Teachers or classmates paste the numbers or formula into SonifyLab in seconds so the student hears the curve rise, flatten, and peak live in headphones.',
  },
  {
    situation: 'Reading Textbook PDFs & Homework',
    whoIsAffected: 'Students studying Physics, Chemistry, Bio, Econ, or Math',
    whatGoesWrongToday:
      'Screen readers say "graphic" or give a vague one-line caption without telling where the peak, zero crossing, or steep jump happens.',
    howSonifyLabHelps:
      'Students load the data or upload a clean screenshot, listen to the 4-second audio sweep, and read or hear the Graph Insights box.',
  },
  {
    situation: 'Lab Experiments & Group Projects',
    whoIsAffected: 'Lab partners and sighted teammates working with blind peers',
    whatGoesWrongToday:
      'Sighted partners end up reading dozens of table rows aloud by hand, which is slow and confusing.',
    howSonifyLabHelps:
      'Both partners share one screen: the sighted student sees the visual line while the blind student explores it by ear and keyboard.',
  },
  {
    situation: 'Exam Revision & Practice',
    whoIsAffected: 'Students preparing alone without a tutor nearby',
    whatGoesWrongToday:
      'Special raised-ink (tactile) paper books cost a lot, take weeks to print, and do not cover custom homework sheets.',
    howSonifyLabHelps:
      'Students download a clean Study Card summary or use Blindfold Mode and key-point jump buttons to practice anytime for free.',
  },
];

export const CORE_FEATURES: FeatureDetail[] = [
  {
    number: '01',
    name: 'All-Subjects STEM Graph Library (Not Just Math)',
    whatItDoes:
      'Comes ready with real school and college graphs across Physics, Chemistry, Biology, Economics, and Math—and keeps real-world axis names and units.',
    howItWorksSimply:
      'Instead of only showing dry "x" and "y" numbers, every graph remembers what the axes actually mean, like Time (seconds) vs. Velocity (meters per second) in Physics or Volume (mL) vs. pH in Chemistry.',
    example:
      'Physics Velocity vs. Time · Chemistry pH Titration · Chemistry Heating Curve · Reaction Energy · Biology Enzyme Activity · Economics Supply & Demand · Calculus & Trig.',
  },
  {
    number: '02',
    name: 'Four Easy Ways to Put Any Graph In',
    whatItDoes:
      'Lets students, teachers, or judges bring in a graph in whichever way is easiest for them.',
    howItWorksSimply:
      '1) Pick a ready-made STEM example, 2) Type a math formula like sin(x) or x^2 - 4, 3) Paste a simple table of numbers (CSV) from a science lab, 4) Step through a connected concept flowchart, or 5) Upload a clean screenshot of a textbook chart (optional free-tier AI helper).',
    example:
      'Paste 10 rows of car speed measurements from a science lab and immediately hear when the car sped up, cruised, and braked.',
  },
  {
    number: '03',
    name: 'Left-to-Right Stereo Sound & Up-and-Down Musical Pitch',
    whatItDoes:
      'Turns the shape of any graph line into sound inside normal headphones or laptop speakers.',
    howItWorksSimply:
      'As you move from the left side of the graph to the right side, the sound smoothly moves from your left ear to your right ear. When the line goes up, the musical note gets higher. When the line goes down, the note gets deeper. When the line is flat, the note stays steady.',
    example:
      'In a Chemistry heating curve, you hear the note climb, hold completely steady at the melting plateau, climb again, and hold steady at boiling.',
  },
  {
    number: '04',
    name: 'Gentle Musical Notes Mode vs. Smooth Sound Mode',
    whatItDoes:
      'Lets users choose between a continuous gliding sound or soft piano-style musical steps, plus a volume slider and instant Mute key.',
    howItWorksSimply:
      'Plain computer beeps hurt your ears after 10 seconds. SonifyLab uses soft envelopes and optional musical scale steps so listening feels calm and pleasant during long study sessions.',
    example:
      'Press M anytime to mute instantly, or switch to Musical Notes mode for easy pitch steps.',
  },
  {
    number: '05',
    name: 'Meaning-Aware Voice Reader & Screen-Reader Safe Toggle',
    whatItDoes:
      'Reads out exact values and what they mean in that subject—or switches to bells-only if the student already uses a screen reader.',
    howItWorksSimply:
      'Built-in browser speech announces helpful facts like "At 4 seconds, velocity is 0 meters per second—direction changes." If a student already runs NVDA or VoiceOver, one click switches SonifyLab to Chimes-Only mode so two voices never talk over each other.',
    example:
      'Avoids cold robot numbers by speaking the real unit labels from the science or economics chart.',
  },
  {
    number: '06',
    name: 'The "Graph Insights & Key Points" Explanation Box',
    whatItDoes:
      'Automatically studies the graph and shows a plain-English box explaining how the graph varies and listing every important point.',
    howItWorksSimply:
      'Top half tells the story of the line ("Rises from 0 s to 4 s -> stays flat until 7 s -> drops below zero at 9 s") with a "Read Summary Aloud" button. Bottom half lists every key spot: Highest Peak (Max), Lowest Valley (Min), Start Value (Y-Intercept), Zero Crossings, Flat Plateaus, Steepest Jump, and Curve Intersections. Clicking any item jumps the sound right to that point.',
    example:
      'In a Chemistry titration curve, the box automatically spotlights the exact Steepest Jump (equivalence point) so you can click and hear it in one second.',
  },
  {
    number: '07',
    name: 'Comparing Two Graphs at the Same Time',
    whatItDoes:
      'Plays two curves together using two different instrument tones and rings a clear bell where they meet.',
    howItWorksSimply:
      'Curve A uses a soft flute-like sound and Curve B uses a warm plucked sound. When the two lines cross each other, a special harmony chime plays and announces the crossing point.',
    example:
      'Compare Car A vs. Car B in Physics, Catalyzed vs. Uncatalyzed reactions in Chemistry, or Supply vs. Demand in Economics.',
  },
  {
    number: '08',
    name: 'Keyboard-First Navigation & "Blindfold Ear Challenge"',
    whatItDoes:
      'Works 100% without a mouse—and includes a 15-second Blindfold Challenge so sighted teachers and judges can test their own ears.',
    howItWorksSimply:
      'Press Space to play a 4-second sweep across the whole graph, Left/Right arrows to walk step-by-step, and Up/Down arrows to switch curves. In Blindfold Mode, the line hides on screen so a judge tries to find the Peak using only headphones, then reveals the graph to see how accurate they were.',
    example:
      'Turns a hackathon demo into an unforgettable hands-on moment for judges in under 20 seconds.',
  },
  {
    number: '09',
    name: 'High-Contrast Mode & 1-Click Accessible Study Card Export',
    whatItDoes:
      'Supports low-vision readers with bold dark high-contrast colors and exports clean revision notes in one click.',
    howItWorksSimply:
      'Every important landmark uses both a clear shape symbol (triangle, circle, diamond) and a text label—never color alone. One click downloads a clean summary sheet of how the graph varies and all its max/min/key points for exam prep.',
    example:
      'Helpful for students with partial sight as well as completely blind learners and their teachers.',
  },
];

export const PROS_LIST: ProConItem[] = [
  {
    title: '100% Free Forever for Core Use',
    explanation:
      'The sound engine, spoken voice, graph drawing, math calculator, table reader, and Graph Insights box all run directly inside a normal web browser. There are no paid subscriptions, no cloud database bills, and no usage limits.',
  },
  {
    title: 'Solves a Massive, Real Problem With Proof',
    explanation:
      'Every blind or low-vision STEM student hits the "unreadable chart" wall. Because SonifyLab handles Physics, Chemistry, Biology, Economics, and Math, it helps across almost every school and college subject.',
  },
  {
    title: 'Beats Generic AI Chatbots Hands-Down',
    explanation:
      'A normal text chatbot cannot play real-time stereo sound as your finger or arrow key moves across a curve, cannot let you hear two lines cross in your ears, and often guesses math numbers wrong. SonifyLab uses exact math for every landmark.',
  },
  {
    title: 'Works Even If Someone Watches on Mute',
    explanation:
      'Thanks to the Graph Insights & Key Points box and the live moving pitch/ear meter on screen, a user or judge still sees the exact variation story and every max, min, plateau, and crossing clearly even without headphones.',
  },
  {
    title: 'Easy for a 1st-Year Student to Build & Explain',
    explanation:
      'One universal (X, Y) engine powers every subject. The core math is straightforward—left/right position maps to left/right ear, height maps to note frequency—making it easy to explain clearly to hackathon judges.',
  },
];

export const CONS_LIST: ProConItem[] = [
  {
    title: 'If Judges Keep Their Laptop Muted, They Miss the Sound Magic',
    explanation:
      'Audio apps fail if reviewers test them silently without turning speakers on.',
    fixOrNote:
      'How we fix it: Put a clear "Turn On Sound & Test Chime" button at the top, add a visual Left/Right & Pitch bar on screen, and include the written Graph Insights box.',
  },
  {
    title: 'Raw Computer Beeps Can Hurt Ears Quickly',
    explanation:
      'Continuous raw sine-wave tones feel harsh and tiring after 15 seconds.',
    fixOrNote:
      'How we fix it: Soft volume fade-in/fade-out, comfortable pitch range (220 Hz to 880 Hz), a Musical Notes toggle, and a quick Mute key.',
  },
  {
    title: 'Messy Photos of Handwritten Notebook Graphs Are Hard to Read',
    explanation:
      'Camera photos with shadows, glare, or messy handwriting cannot be converted into exact math reliably.',
    fixOrNote:
      'How we fix it: Make exact Formulas, CSV Data Tables, STEM Presets, and Flowcharts the main reliable path (100% accurate), and treat clean chart-image upload strictly as a bonus helper.',
  },
  {
    title: 'Browser Voice Can Talk Over a Real Screen Reader',
    explanation:
      'If a blind student already uses NVDA or VoiceOver, browser speech talking at the same time causes overlapping audio.',
    fixOrNote:
      'How we fix it: Include a 1-click "Chimes Only / Voice On" switch so screen-reader users only hear clean musical cues while their own reader speaks.',
  },
  {
    title: 'Too Many Controls on One Screen Can Confuse First-Time Users',
    explanation:
      'Putting subjects, formulas, sound sliders, and insight lists all in one crowded box feels overwhelming.',
    fixOrNote:
      'How we fix it: Split the workspace cleanly into two calm zones—the interactive Graph Stage on the left and clean tabbed Controls + Insights on the right.',
  },
];

export const ARCHITECTURE_STEPS = [
  {
    step: 'Step 1 · Inputs & STEM Presets',
    detail:
      'User picks a Physics/Chemistry/Bio/Econ/Math preset, types a formula, pastes CSV numbers, builds a flowchart, or uploads a clean chart image.',
  },
  {
    step: 'Step 2 · Exact Point & Landmark Math',
    detail:
      'Browser JavaScript turns the input into (x, y) points and scans once for Max, Min, Zero Crossings, Y-Intercept, Plateaus, Steepest Slope, and Intersections.',
  },
  {
    step: 'Step 3 · Visual Canvas + Insights Box',
    detail:
      'Draws a high-contrast accessible chart (with Blindfold Mode option) and fills the Graph Insights & Key Points box with plain-English variation steps.',
  },
  {
    step: 'Step 4 · Stereo Sound & Spoken Voice',
    detail:
      'Browser Web Audio maps X to Left/Right stereo ear balance and Y to soft musical pitch, rings landmark chimes, and triggers optional Web Speech readouts.',
  },
];

export const FINAL_SHORT_SUMMARY =
  'In short: Blind students get stuck on science and math graphs because screen readers cannot read pictures. SonifyLab turns any Physics, Chemistry, Biology, Economics, or Math graph into left-to-right stereo sound, musical notes, and a plain-English Graph Insights box that explains how the line changes and lets you jump straight to every max, min, plateau, steep jump, and crossing point—completely free inside any web browser.';
