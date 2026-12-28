insert into product (id, category, position) values
  ('mug', 'brew', 1),
  ('dripper', 'brew', 2),
  ('filters', 'brew', 3),
  ('notebook', 'write', 4),
  ('pen', 'write', 5),
  ('refills', 'write', 6),
  ('lamp', 'desk', 7),
  ('timer', 'desk', 8),
  ('tray', 'desk', 9);

insert into variant (id, product_id, option, price_cents, initial_stock, position) values
  ('mug-sand', 'mug', 'sand', 1800, 12, 1),
  ('mug-green', 'mug', 'green', 1800, 9, 2),
  ('mug-coal', 'mug', 'coal', 1800, 4, 3),
  ('dripper', 'dripper', null, 3200, 14, 4),
  ('filters', 'filters', null, 900, 60, 5),
  ('notebook-dots', 'notebook', 'dots', 1600, 22, 6),
  ('notebook-lines', 'notebook', 'lines', 1600, 18, 7),
  ('pen', 'pen', null, 2400, 11, 8),
  ('refills', 'refills', null, 800, 40, 9),
  ('lamp', 'lamp', null, 6800, 1, 10),
  ('timer', 'timer', null, 2800, 8, 11),
  ('tray', 'tray', null, 2200, 10, 12);
