const { jStat } = require('jstat'), p = x => console.log(JSON.stringify(x));
const a = [2, 4, 4, 4, 5, 5, 7, 9], b = [1, 3, 2, 5, 4, 6, 8, 7];
p([jStat.mean(a), jStat.median(a), jStat.mode(a), jStat.variance(a), jStat.stdev(a, true), jStat.skewness(a), jStat.kurtosis(a), jStat.quartiles(a), jStat.percentile(a, 0.3), jStat.covariance(a, b), jStat.corrcoeff(a, b), jStat.spearmancoeff(a, b), jStat.histogram(a, 3)]);
for (const [d, ...q] of [['normal', 1, 2], ['studentt', 5], ['chisquare', 4], ['centralF', 3, 7], ['beta', 2, 3], ['gamma', 2, 2], ['exponential', 0.5], ['lognormal', 0, 1], ['weibull', 2, 1], ['uniform', 0, 2], ['cauchy', 0, 1]]) p([d, jStat[d].pdf(0.7, ...q), jStat[d].cdf(0.7, ...q), jStat[d].inv(0.3, ...q), jStat[d].mean && jStat[d].mean(...q)]);
p([jStat.binomial.pdf(3, 10, 0.4), jStat.binomial.cdf(3, 10, 0.4), jStat.poisson.pdf(2, 3), jStat.poisson.cdf(2, 3), jStat.negbin.pdf(2, 3, 0.4), jStat.hypgeom.pdf(1, 20, 7, 12), jStat.triangular.cdf(0.4, 0, 1, 0.5)]);
p([jStat.gammafn(5.5), jStat.gammaln(100), jStat.betafn(2, 3), jStat.erf(0.5), jStat.erfcinv(0.3), jStat.ibeta(0.4, 2, 3), jStat.factorial(20), jStat.combination(10, 4)]);
p([jStat.ttest(5, a), jStat.anovaftest(a, b, [1, 2, 3]), jStat.tukeyhsd([a, b]), jStat.normalci(5, 0.05, a), jStat.tci(5, 0.05, a), jStat.ztest(5, a)]);
const m = [[4, 2, 1], [2, 5, 3], [1, 3, 6]]; p([jStat.det(m), jStat.inv(m), jStat.multiply(m, m), jStat.transpose([[1, 2], [3, 4]]), jStat.lu(m), jStat.cholesky(m), jStat.jacobi(m), jStat.QR(m)]);
p(jStat(m).sum()); p(jStat.models.ols([1, 2, 3, 5], [[1, 1], [1, 2], [1, 3], [1, 4]]).coef); p(jStat.seq(1, 9, 5));
