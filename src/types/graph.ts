export type SubjectCategory =
  | 'Physics'
  | 'Chemistry'
  | 'Biology'
  | 'Economics'
  | 'Computer Science'
  | 'Mathematics';

export type GraphKind =
  | 'cartesian'
  | 'dual'
  | 'parametric'
  | 'polar'
  | 'inequality'
  | 'step'
  | 'bar'
  | 'scatter'
  | 'pie'
  | 'flowchart';

export type SoundMode = 'musical' | 'smooth' | 'ticks';

export interface GraphPoint {
  x: number;
  y: number;
  label?: string;
  gapBefore?: boolean;
  t?: number;
}

export interface GraphSeries {
  id: string;
  name: string;
  points: GraphPoint[];
  colorKey: 'primary' | 'secondary';
}

export type LandmarkType =
  | 'max'
  | 'min'
  | 'zero'
  | 'yIntercept'
  | 'plateau'
  | 'steepest'
  | 'intersection'
  | 'asymptote';

export interface GraphLandmark {
  id: string;
  type: LandmarkType;
  label: string;
  detail: string;
  x: number;
  y: number;
  seriesId: string;
  pointIndex: number;
  symbol: string;
}

export interface VariationPhase {
  direction: 'rising' | 'falling' | 'flat';
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  startIndex: number;
  endIndex: number;
  summary: string;
}

export interface GraphInsights {
  phases: VariationPhase[];
  variationHeadline: string;
  domainInterpretation: string;
  landmarks: GraphLandmark[];
  regression?: {
    slope: number;
    intercept: number;
    rSquared: number;
  };
  integralEstimate?: number;
}

export interface FlowNode {
  id: string;
  label: string;
  description: string;
  xNorm: number;
  yNorm: number;
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

export interface StemGraphConfig {
  id: string;
  title: string;
  subtitle: string;
  subject: SubjectCategory;
  kind: GraphKind;
  xLabel: string;
  xUnit: string;
  xDefinition?: string;
  yLabel: string;
  yUnit: string;
  yDefinition?: string;
  measuresSummary?: string;
  whyItVaries?: string;
  formulaA?: string;
  formulaB?: string;
  parametricX?: string;
  parametricY?: string;
  tMin?: number;
  tMax?: number;
  polarFormula?: string;
  thetaMax?: number;
  defaultWindow: {
    xMin: number;
    xMax: number;
    yMin: number;
    yMax: number;
  };
  staticSeries?: GraphSeries[];
  flowNodes?: FlowNode[];
  flowEdges?: FlowEdge[];
  inequalityMode?: 'below' | 'above';
  showTangentDefault?: boolean;
  showAreaDefault?: boolean;
}

export const SUBJECT_OPTIONS: SubjectCategory[] = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Economics',
  'Computer Science',
];

export interface EquationFormState {
  formulaA: string;
  hasSecondLine: boolean;
  formulaB: string;
  xMinStr: string;
  xMaxStr: string;
  customTitle: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  subject: SubjectCategory;
  showMetaAccordion: boolean;
}

export interface CsvGridRow {
  id: string;
  x: string;
  y: string;
}

export interface CsvFormState {
  subject: SubjectCategory;
  xHeader: string;
  yHeader: string;
  rows: CsvGridRow[];
  showRawCsv: boolean;
  rawCsvText: string;
  csvKind: 'cartesian' | 'bar' | 'scatter';
}

export type SavePresetResult = 'saved' | 'updated';

