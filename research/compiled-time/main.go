// Research-only time predicates; validated synthetic input, no application entrypoint.
package main

import (
 "bufio"
 "fmt"
 "os"
 "sort"
 "strconv"
 "strings"
)

type span struct{ start, end int }
func number(s string) int {
 n,e:=strconv.Atoi(s); if e!=nil || n<0 || n>=1440 {panic("invalid minute")}; return n
}
func spans(s string) []span {
 if s=="-" {return nil}
 var out []span
 for _, item:=range strings.Split(s,",") {
  p:=strings.Split(item,":"); if len(p)!=2 {panic("invalid interval")}
  a,b:=number(p[0]),number(p[1]); if a>=b {panic("invalid interval")}; out=append(out,span{a,b})
 }
 return out
}
func covered(t span, a []span) bool {
 sort.Slice(a,func(i,j int)bool{return a[i].start<a[j].start})
 end:=t.start
 for _,s:=range a {if s.start>end {break}; if s.end>end {end=s.end}; if end>=t.end {return true}}
 return false
}
func overlap(t span,a []span) bool {
 for _,s:=range a {if t.start<s.end && s.start<t.end {return true}}; return false
}
func bit(v bool) int {if v {return 1}; return 0}
func main(){
 scanner:=bufio.NewScanner(os.Stdin)
 for scanner.Scan(){
  p:=strings.Split(scanner.Text(),"\t"); if len(p)!=4 {panic("invalid case")}
  t:=span{number(p[0]),number(p[1])};if t.start>=t.end {panic("invalid target")}
  fmt.Printf("%d\t%d\n",bit(covered(t,spans(p[2]))),bit(overlap(t,spans(p[3]))))
 }
 if err:=scanner.Err();err!=nil {panic(err)}
}
