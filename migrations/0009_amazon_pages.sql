-- Each product's own page on Amazon, so its button no longer searches for the name. An address the owner saved stays.
-- A new database gets these from content/products.json.
WITH found (id, asin) AS (VALUES
  ('switch-pro-controller', 'B01NAWKYZ0'),
  ('mx-master-3s', 'B09HM94VDS'),
  ('echo-dot', 'B09B8W5FW7'),
  ('quest-3s', 'B0DDK1WM9K'),
  ('dualsense', 'B0CQKKHT5J'),
  ('airpods-pro-3', 'B0FQFB8FMG'),
  ('joy-con', 'B01N6QKT7H'),
  ('airtag', 'B0933BVK6T'),
  ('trigkey-s5', 'B0CDP6Q36T'),
  ('minisforum-n40', 'B0CF9M89TD'),
  ('intel-nuc-10', 'B09DSQMXHX'),
  ('dell-optiplex-3060-micro', 'B0F7J13F1K'),
  ('raspberry-pi-5', 'B0CK2FCG1K'),
  ('raspberry-pi-zero-wh', 'B07C7FHJDX'),
  ('raspberry-pi-pico-wh', 'B0C58X9Q77'),
  ('synology-ds223j', 'B0C8814GKB'),
  ('qnap-tvs-951x', 'B07F14CJJK'),
  ('samsung-990-pro', 'B0BHJF2VRN'),
  ('samsung-t7-shield', 'B09VLK9W3S'),
  ('sandisk-extreme-portable-ssd', 'B08GTYFC37'),
  ('kingston-fury-impact-ddr5', 'B0BRTJ4Q94'),
  ('corsair-vengeance-ddr5', 'B0DPJ96Y4W'),
  ('tp-link-tl-sg1005d', 'B000N99BBC'),
  ('tp-link-archer-ax10', 'B07ZSDR49S'),
  ('ubiquiti-uap-ac-lite', 'B015PR20GY'),
  ('server-rack-cabinet', 'B000BK1QQQ'),
  ('keystone-patch-panel', 'B0072JVT02'),
  ('apc-back-ups', 'B01FWAZEIU'),
  ('cat6-ethernet-cable', 'B007NZWF58'),
  ('usb-a-to-usb-c-cable', 'B07DC5PPFV'),
  ('network-cable-tester', 'B0925826M2'),
  ('yubikey-5-nfc', 'B07HBD71HL'),
  ('keychron-k8', 'B08B5WFP9S'),
  ('elgato-stream-deck-plus', 'B0BJL8SJ59'),
  ('apple-tv-4k', 'B0BJLDVJTC'),
  ('anker-521-power-bank', 'B0B4VZ8VYQ')
)
UPDATE products SET asin = (SELECT asin FROM found WHERE found.id = products.id) WHERE asin = '' AND id IN (SELECT id FROM found);

-- Where the product is a kind of thing or a series, its page says which one the button opens.
WITH named (id, which) AS (VALUES
  ('server-rack-cabinet', 'Tripp Lite SR42UB'),
  ('keystone-patch-panel', 'Cable Matters, 24 ports'),
  ('apc-back-ups', 'Back-UPS BE600M1, 600 VA'),
  ('cat6-ethernet-cable', 'Cable Matters, 25 feet, blue'),
  ('usb-a-to-usb-c-cable', 'Anker, two 6-foot cables'),
  ('network-cable-tester', 'Klein Tools VDV526-200')
)
UPDATE products SET details = json_insert(details, '$[#]', json_object('name', 'On Amazon', 'value', (SELECT which FROM named WHERE named.id = products.id)))
WHERE id IN (SELECT id FROM named) AND details NOT LIKE '%"On Amazon"%';
