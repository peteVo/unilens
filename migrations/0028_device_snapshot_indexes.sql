-- Cover account-scoped, immutable-ID keyset pagination for paired devices.
CREATE INDEX courses_device_snapshot ON courses(user_id,id);
CREATE INDEX items_device_snapshot ON items(user_id,id);
