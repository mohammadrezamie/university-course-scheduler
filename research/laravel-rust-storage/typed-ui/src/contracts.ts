/** Explicit view DTOs only; the existing authenticated client remains sole transport/revision authority. */
export type Demand = Readonly<{known:number;unknown:number;requested:number;assigned:number;remaining:number;excess:number;page:number;more:boolean}>;
export type Overview = Readonly<{courses:number;instructors:number;groups:number;contextSessions:number;demand:Demand;archived:boolean}>;
export type Session = Readonly<{id:string;day:number;startMinute:number;endMinute:number;title:string;instructor:string;room:string;group:string;provisional:boolean;external:boolean;coverageUnknown:boolean;lane:number;lanes:number}>;
export type Day = Readonly<{day:number;sessions:readonly Session[]}>;
export type Agenda = Readonly<{start:number;end:number;days:readonly Day[];count:number;revision:number;termLabel:string;fileLabel:string}>;
export type DayChoice = "all"|"0"|"1"|"2"|"3"|"4"|"5"|"6";
export type AgendaFilter=Readonly<{day:DayChoice;instructor:string}>;
export type Proposal = Readonly<{rows:readonly (readonly string[])[];unassigned:number|null}>;
export type Capacity=Readonly<{capacity:number|null;known:number;unknown:number;unallocated:number|null;sessions:number;revision:number;editable:boolean;participants:readonly Readonly<{key:string;name:string;code:string;program:string;cohort:string;theory100:number;practical100:number;seats:number|null;coverage:"pending"|"common"|"additional-required"}>[]}>;
export type ViewBridge=Readonly<{
 capacity:(host:HTMLElement,model:Capacity)=>void;
 proposal:(host:HTMLElement,model:Proposal)=>void;
 overview:(host:HTMLElement,model:Overview|null)=>void;
 agenda:(grid:HTMLElement,list:HTMLElement,model:Agenda,filter:AgendaFilter)=>void;
 table:(host:HTMLElement,rows:readonly (readonly (string|number)[])[])=>void;
 names:(host:HTMLElement,rows:readonly Readonly<{id:string;name:string}>[])=>void;
 clear:(host:HTMLElement)=>void;
}>;
declare global { interface Window { VahedchiTypedViews?:ViewBridge } }
