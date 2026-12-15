// Research-only time predicates; validated synthetic input, no application entrypoint.
use std::io::{self, BufRead};
type Span = (u16, u16);
fn number(s: &str) -> u16 {
    let n: u16 = s.parse().expect("invalid minute");
    assert!(n < 1440);
    n
}
fn spans(s: &str) -> Vec<Span> {
    if s == "-" { return vec![]; }
    s.split(',').map(|item| {
        let (a,b) = item.split_once(':').expect("invalid interval");
        let p = (number(a),number(b));
        assert!(p.0 < p.1);
        p
    }).collect()
}
fn covered(t: Span, mut a: Vec<Span>) -> bool {
    a.sort_unstable_by_key(|s| s.0);
    let mut end = t.0;
    for s in a {
        if s.0 > end { break; }
        end = end.max(s.1);
        if end >= t.1 { return true; }
    }
    false
}
fn overlap(t: Span, a: Vec<Span>) -> bool {
    a.iter().any(|s| t.0 < s.1 && s.0 < t.1)
}
fn main() {
    for line in io::stdin().lock().lines() {
        let line = line.expect("read case");
        let p: Vec<_> = line.split('\t').collect();
        assert_eq!(p.len(),4);
        let t = (number(p[0]),number(p[1]));
        assert!(t.0 < t.1);
        println!("{}\t{}", u8::from(covered(t,spans(p[2]))),u8::from(overlap(t,spans(p[3]))));
    }
}
