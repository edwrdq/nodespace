// Uses real packages from npm; the engine must print what node prints. See tests/npm.py
import * as A from 'd3-array';
import * as SC from 'd3-scale';
import * as FM from 'd3-format';
const d = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5], p = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
p([A.mean(d), A.median(d), A.deviation(d), A.quantile(d, 0.9), A.extent(d), A.ticks(0, 9.7, 5), A.bin()(d).map(function (b) { return b.length; })]); p(Array.from(A.rollup(d, function (v) { return v.length; }, function (x) { return x % 3; }))); var sc = SC.scaleLinear().domain([0, 97]).range([0, 960]).nice(); p([sc(13), sc.invert(100), sc.ticks(4), SC.scaleLog().domain([1, 1e3])(50), SC.scaleBand(['a', 'b', 'c'], [0, 100]).padding(0.1)('b'), SC.scaleTime([new Date(0), new Date(1e10)], [0, 1])(new Date(5e9))]); p(SC.scaleLinear(['red', 'blue'], [0, 1]).domain([0, 1]).range(['#f00', '#00f'])(0.3)); p(['.2f', ',.0f', '$,.2f', '.3s', '+.1%', '08.3f', '#x', '~g', '^20', '.2e', '(,d'].map(function (f) { return FM.format(f)(-1234.5678); }));
