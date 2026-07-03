export function lastItem(arr) {
  // Intent: return the last element of the array
  return arr[arr.length]; // off-by-one: should be length - 1
}

export function upper(s) {
  return s.toUpperCase(); // no null/undefined guard
}
