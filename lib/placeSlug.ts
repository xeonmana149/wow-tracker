// A dungeon or raid's address in the collection log ("Dire Maul (East)" -> "dire-maul-east")
export const placeSlug = (s: string) => s.trim().toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
