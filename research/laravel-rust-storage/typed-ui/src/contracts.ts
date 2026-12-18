/** Explicit view DTOs only; the existing authenticated client remains sole transport/revision authority. */
export type Demand = Readonly<{known:number;unknown:number;requested:number;assigned:number;remaining:number;excess:number;page:number;more:boolean}>;
export type Overview = Readonly<{courses:number;instructors:number;groups:number;contextSessions:number;demand:Demand;archived:boolean}>;
export type TimingInterval=Readonly<{startMinute:number;endMinute:number}>;
export type Session = Readonly<{courses?:readonly Readonly<{id:string;name:string;cohort:string}>[];teachingMinutes:number|null;segments:readonly (TimingInterval & Readonly<{kind:"theory"|"practical"}>)[];breaks:readonly TimingInterval[];id:string;day:number;startMinute:number;endMinute:number;title:string;instructor:string;room:string;group:string;provisional:boolean;external:boolean;coverageUnknown:boolean;lane:number;lanes:number}>;
export type Day = Readonly<{day:number;sessions:readonly Session[]}>;
export type Agenda = Readonly<{start:number;end:number;days:readonly Day[];count:number;revision:number;termLabel:string;fileLabel:string}>;
export type DayChoice = "all"|"0"|"1"|"2"|"3"|"4"|"5"|"6";
export type AgendaFilter=Readonly<{day:DayChoice;instructor:string;showGrid:boolean}>;
export type Proposal = Readonly<{rows:readonly (readonly string[])[];unassigned:number|null;qualityStatus:string;quality:Readonly<{minimum:number;mean:number;spread:number}>|null}>;
export type AuditEvent=Readonly<{id:string;term:string|null;revision:number;actor:string;role:string;operation:string;entity:string;at:string;before:unknown;after:unknown;changedFields:readonly string[]}>;
export type ViewBridge=Readonly<{
 history:(host:HTMLElement,rows:readonly AuditEvent[])=>void;
 proposal:(host:HTMLElement,model:Proposal)=>void;
 overview:(host:HTMLElement,model:Overview|null)=>void;
 agenda:(grid:HTMLElement,list:HTMLElement,model:Agenda,filter:AgendaFilter)=>void;
 table:(host:HTMLElement,rows:readonly (readonly (string|number)[])[])=>void;
 faculty:(host:HTMLElement,groups:readonly FacultyGroup[])=>void;
 names:(host:HTMLElement,rows:readonly Readonly<{id:string;name:string}>[])=>void;
 clear:(host:HTMLElement)=>void;
}>;
declare global { interface Window { VahedchiTypedViews?:ViewBridge } }

export type FacultyGroup=Readonly<{
 id:string;
 title:string;
 people:readonly Readonly<{id:string;name:string;detail:string}>[];
}>;
