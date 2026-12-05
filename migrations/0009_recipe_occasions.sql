-- Third tag layer: OCCASION (optional, multi-select, fixed list in code; currently just Christmas).
-- Same shape as recipe_food_types in 0006 and 0008: composite primary key (no duplicates), CHECK
-- for the fixed list, cascade on recipe delete, and an index on the tag column for filtering.
-- Purely additive: no existing table is touched. To add an occasion later, a new migration must
-- rebuild this table with the wider CHECK list (as 0008 did for recipes).
CREATE TABLE recipe_occasions (
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  occasion TEXT NOT NULL CHECK (occasion IN ('Christmas')),
  PRIMARY KEY (recipe_id, occasion)
) WITHOUT ROWID;

CREATE INDEX idx_recipe_occasions_occasion ON recipe_occasions(occasion);
