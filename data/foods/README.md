# Dữ liệu món ăn (food seed)

- `ingredients.json`: nguyên liệu, dinh dưỡng trên 100 g.
- `dishes.json`: món ăn Việt Nam, mô tả bằng công thức (`recipe`) cho một phần ăn mặc định.

Cả hai file được kiểm tra bằng schema `foodSeedFile` trong `src/lib/nutrition/food-data.ts` rồi nạp vào DB bằng `npm run db:seed-foods`.

## Nguồn và giấy phép

Số liệu nguyên liệu lấy từ **USDA FoodData Central, bộ SR Legacy** (bản CSV 2018-04). Dữ liệu này thuộc phạm vi công cộng (public domain / CC0 1.0). Trích dẫn:

> U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov

Mỗi nguyên liệu có `source.ref` (`FDC <id>: <tên USDA>`) và `source.url` để kiểm tra lại. Các giá trị (kcal, đạm, carb, béo, chất xơ, đường, natri) được sinh bằng script từ file CSV, không nhập tay. Năng lượng làm tròn đến số nguyên, các chất khác làm tròn 1 chữ số thập phân, natri tính theo mg.

Mã chất dinh dưỡng SR dùng ở đây: 208 năng lượng, 203 đạm, 205 carb (by difference), 204 béo, 291 chất xơ, 269 đường tổng, 307 natri.

`confidence`:
- `reference`: USDA có đúng loại thực phẩm đó.
- `rough_estimate`: USDA không có, nên dùng một mục gần giống. Mục được dùng thay ghi trong `assumptions` (ví dụ: bánh tráng dùng số liệu bột gạo, chả lụa dùng giăm bông nạc, cá basa dùng cá nheo Mỹ).
- `recipe_estimate`: món ăn tính từ công thức.

## Cách tính dinh dưỡng món ăn

Món ăn không lưu số dinh dưỡng. Mỗi món có `recipe` là danh sách nguyên liệu ở dạng **đã nấu, như khi ăn** (cơm chín, bún chín, nước dùng, thịt chín), tính bằng gam cho một phần mặc định. Dinh dưỡng của một phần:

```
tổng theo nguyên liệu: per100g × gram / 100
```

Tổng gam của công thức bằng khối lượng phần ăn đầu tiên trong `servings`. Dầu ăn được ghi riêng cho món chiên, xào. Phần nước chấm chỉ tính lượng thường ăn hết. `assumptions` ghi lại công thức, khẩu phần và lượng dầu đã giả định. Đây là số ước tính: cách nấu, khẩu phần thực tế và từng quán đều làm kết quả khác đi.

Một số quy ước:
- Miến, trân châu ghi theo khối lượng khô, cộng thêm `water` cho phần nước ngấm vào.
- Mực xào, rau muống xào tính theo khối lượng sống. Đĩa thực tế nhẹ hơn vì bị co.
- Món chay chỉ dùng nguyên liệu thực vật, trứng, sữa và không dùng nước mắm (nêm muối hoặc nước tương).

## Giá

`priceVnd` là giá **ước tính** cho phần ăn mặc định ở Hà Nội và TP.HCM năm 2026, kèm `priceNote` cho biết đó là giá quán hay chi phí tự nấu. Giá thay đổi theo nơi bán. Món nào không ước được giá hợp lý thì bỏ trống.

## Thêm một món

1. **Nguyên liệu:** tìm mục SR Legacy trên https://fdc.nal.usda.gov, chép đúng các giá trị trên 100 g, ghi `source.ref` / `source.url` theo FDC id, đặt `allergens` (nước mắm là `fish`, mắm tôm và dầu hào là `shellfish`, đậu phụ là `soy`, mì và nước tương là `gluten`...) và `animal`. Nếu chỉ có mục gần giống thì dùng `confidence: "rough_estimate"` và ghi rõ mục thay thế trong `assumptions`.
2. **Món ăn:** thêm vào `dishes.json` với `recipe` gồm id nguyên liệu và số gam đã nấu. `servings[0].grams` phải bằng tổng gam của công thức. Ghi `assumptions` bằng tiếng Việt.
3. Nhãn khẩu phần chỉ ghi đơn vị và bắt đầu bằng "1 ", không ghi số gam (ví dụ `{ "label": "1 tô", "grams": 550 }`). Không cần thêm khẩu phần "100 g".
4. `id` viết kebab-case ASCII và không trùng giữa hai file. Chạy lại `npm run db:seed-foods`.
