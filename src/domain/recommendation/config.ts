/** Draft deterministic policy; local/test only, not a quality probability or spending authority. */
export const RECOMMENDATION_CONFIG=Object.freeze({
  maxPreRank:200,maxFinal:20,
  weights:Object.freeze({interest:30,window:25,affinity:20,diversity:15,confidence:10}),
  neutralInterest:15,unknownWindow:10,sameArea:15,near10km:10,near30km:5,uncertainConfidence:5,
});
