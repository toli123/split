// Built-in offline food list. Typical average values per 100 g (kcal | protein | carbs | fat),
// plus a common serving. Good enough for tracking; scan the barcode for exact label values.
// name | category | kcal | P | C | F | serving g | serving label

const TABLE = `
Chicken breast, cooked|chicken|165|31|0|3.6|150|1 breast
Chicken thigh, cooked|chicken|209|26|0|10.9|120|1 thigh
Turkey breast, cooked|turkey|135|30|0|1|120|1 portion
Beef mince 5% fat, cooked|mince|174|28|0|6.5|125|1 portion
Beef mince 15% fat, cooked|mince|250|26|0|15|125|1 portion
Beef steak (sirloin), cooked|steak|206|29|0|9|180|1 steak
Pork loin, cooked|pork|196|27|0|9|150|1 chop
Lamb, cooked|lamb|258|25.6|0|16.5|150|1 portion
Salmon, cooked|salmon|206|22|0|12.4|140|1 fillet
Tuna, canned in water|tuna|116|25.5|0|0.8|100|1 can, drained
Tuna, canned in oil (drained)|tuna|198|29|0|8.2|100|1 can, drained
White fish (cod), cooked|whitefish|105|23|0|0.9|150|1 fillet
Shrimp, cooked|shrimp|99|24|0.2|0.3|100|1 portion
Sardines, canned|sardines|208|24.6|0|11.5|90|1 can
Egg, whole|egg|143|12.6|0.7|9.5|55|1 large egg
Egg white|eggwhite|52|10.9|0.7|0.2|33|1 egg white
Greek yogurt 0%|yogurt|59|10.3|3.6|0.4|170|1 pot
Greek yogurt 2%|yogurt|73|9.9|3.9|1.9|170|1 pot
Greek yogurt, full fat|yogurt|97|9|4|5|170|1 pot
Skyr|skyr|63|11|4|0.2|150|1 pot
Yogurt, plain|yogurt|61|3.5|4.7|3.3|125|1 pot
Cottage cheese|cottage|98|11.1|3.4|4.3|150|1 portion
Quark, low fat|quark|67|12|4|0.3|150|1 portion
Milk, whole|milk|61|3.2|4.8|3.3|250|1 glass
Milk, semi-skimmed|milk|47|3.4|4.9|1.6|250|1 glass
Milk, skimmed|milk|35|3.4|5|0.1|250|1 glass
Whey protein powder|whey|390|78|8|6|30|1 scoop
Protein bar|proteinbar|350|33|33|12|60|1 bar
Feta cheese|cheese|264|14.2|4.1|21.3|30|1 slice
Cheddar cheese|cheese|403|25|1.3|33|30|1 slice
Mozzarella|cheese|280|22|2.2|20|30|1 slice
Kashkaval / yellow cheese|cheese|350|25|2|27|30|1 slice
Cream cheese|cheese|342|6|4.1|34|30|2 tbsp
Tofu, firm|tofu|144|17|2.8|8.7|100|1 portion
Lentils, cooked|lentils|116|9|20|0.4|200|1 cup
Chickpeas, cooked|chickpeas|164|8.9|27.4|2.6|160|1 cup
Beans (kidney / white), cooked|beans|127|8.7|22.8|0.5|180|1 cup
Ham, lean|ham|107|17|1.5|3.7|30|1 slice
Turkey slices (deli)|deli|104|17|3.5|2|30|2 slices
Bacon, cooked|bacon|541|37|1.4|42|16|2 slices
Sausage, pork, cooked|sausage|325|19|1|27|75|1 sausage
Doner / kebab meat|kebab|265|18|5|19|150|1 portion
Meatballs / qofte|meatballs|240|17|6|16|100|3 pieces
Rice, white, cooked|rice|130|2.7|28.2|0.3|180|1 cup
Rice, brown, cooked|rice|123|2.7|25.6|1|180|1 cup
Pasta, cooked|pasta|158|5.8|30.9|0.9|200|1 plate
Oats (dry)|oats|379|13.2|67.7|6.5|50|1/2 cup
Bread, white|bread|266|8.9|49.4|3.3|30|1 slice
Bread, whole wheat|bread|252|12.5|42.7|3.5|32|1 slice
Tortilla wrap|wrap|306|8.2|50|8|60|1 wrap
Pita bread|pita|275|9.1|55.7|1.2|60|1 pita
Bagel|bagel|257|10|50|1.6|95|1 bagel
Potato, boiled|potato|87|1.9|20.1|0.1|200|1 large
Potato, baked|potato|93|2.5|21.2|0.1|200|1 large
Sweet potato, baked|sweetpotato|90|2|20.7|0.2|150|1 medium
French fries|fries|312|3.4|41.4|14.7|120|1 medium portion
Couscous, cooked|couscous|112|3.8|23.2|0.2|160|1 cup
Quinoa, cooked|quinoa|120|4.4|21.3|1.9|185|1 cup
Bulgur, cooked|bulgur|83|3.1|18.6|0.2|180|1 cup
Cornflakes|cereal|357|7.5|84|0.4|30|1 bowl
Granola / muesli|cereal|450|10|64|17|50|1 bowl
Rice cakes|ricecake|387|8.2|81.5|2.8|9|1 cake
Burek with cheese|burek|290|9|30|15|150|1 slice
Croissant|croissant|406|8.2|45.8|21|60|1 croissant
Pancakes|pancakes|227|6.4|28.3|9.7|75|2 pancakes
Banana|banana|89|1.1|22.8|0.3|120|1 medium
Apple|apple|52|0.3|13.8|0.2|180|1 medium
Orange|orange|47|0.9|11.8|0.1|140|1 medium
Grapes|grapes|69|0.7|18.1|0.2|100|1 handful
Strawberries|berries|32|0.7|7.7|0.3|150|1 cup
Blueberries|berries|57|0.7|14.5|0.3|100|1 handful
Watermelon|watermelon|30|0.6|7.6|0.2|280|1 wedge
Pear|pear|57|0.4|15.2|0.1|170|1 medium
Peach|peach|39|0.9|9.5|0.3|150|1 medium
Mango|mango|60|0.8|15|0.4|165|1 cup
Pineapple|pineapple|50|0.5|13.1|0.1|165|1 cup
Kiwi|kiwi|61|1.1|14.7|0.5|70|1 kiwi
Dates, dried|dates|282|2.5|75|0.4|24|3 dates
Raisins|raisins|299|3.1|79|0.5|30|1 small handful
Avocado|avocado|160|2|8.5|14.7|100|1/2 avocado
Broccoli|broccoli|34|2.8|6.6|0.4|150|1 portion
Spinach|spinach|23|2.9|3.6|0.4|50|1 handful
Tomato|tomato|18|0.9|3.9|0.2|120|1 medium
Cucumber|cucumber|15|0.7|3.6|0.1|150|1/2 cucumber
Carrot|carrot|41|0.9|9.6|0.2|60|1 medium
Bell pepper|pepper|26|1|6|0.3|120|1 pepper
Onion|onion|40|1.1|9.3|0.1|100|1 medium
Lettuce / mixed salad|salad|15|1.4|2.9|0.2|80|1 bowl
Green beans|greenbeans|31|1.8|7|0.2|125|1 portion
Peas|peas|81|5.4|14.5|0.4|80|1 portion
Sweetcorn|corn|96|3.4|21|1.5|80|1 portion
Mushrooms|mushrooms|22|3.1|3.3|0.3|100|1 portion
Zucchini|zucchini|17|1.2|3.1|0.3|150|1 medium
Cabbage|cabbage|25|1.3|5.8|0.1|100|1 portion
Olives|olives|115|0.8|6.3|10.7|30|10 olives
Olive oil|oil|884|0|0|100|14|1 tbsp
Butter|butter|717|0.9|0.1|81|10|1 pat
Peanut butter|peanutbutter|588|25|20|50|16|1 tbsp
Almonds|nuts|579|21.2|21.6|49.9|28|1 handful
Walnuts|nuts|654|15.2|13.7|65.2|28|1 handful
Peanuts|nuts|567|25.8|16.1|49.2|28|1 handful
Cashews|nuts|553|18.2|30.2|43.9|28|1 handful
Mixed nuts|nuts|607|20|21|54|28|1 handful
Sunflower seeds|seeds|584|20.8|20|51.5|28|1 handful
Chia seeds|seeds|486|16.5|42.1|30.7|12|1 tbsp
Mayonnaise|mayo|680|1|0.6|75|14|1 tbsp
Hummus|hummus|166|7.9|14.3|9.6|30|2 tbsp
Ketchup|ketchup|101|1|27.4|0.1|17|1 tbsp
Dark chocolate 70%|chocolate|598|7.8|45.9|42.6|20|2 squares
Milk chocolate|chocolate|535|7.7|59.4|29.7|25|1 small bar
Ice cream, vanilla|icecream|207|3.5|23.6|11|66|1 scoop
Honey|honey|304|0.3|82.4|0|21|1 tbsp
Jam|jam|250|0.4|62|0.1|20|1 tbsp
Sugar|sugar|387|0|100|0|4|1 tsp
Hazelnut chocolate spread|spread|539|6.3|57.5|30.9|15|1 tbsp
Biscuits / cookies|biscuits|480|6|65|22|12|1 biscuit
Potato chips / crisps|crisps|536|7|53|35|30|1 small bag
Popcorn, air-popped|popcorn|387|12.9|77.8|4.5|25|1 bowl
Pizza, margherita|pizza|266|11|33|10|107|1 slice
Cheeseburger|burger|255|13|24|12|220|1 burger
Cola / soft drink|softdrink|42|0|10.6|0|330|1 can
Orange juice|juice|45|0.7|10.4|0.2|250|1 glass
Beer|beer|43|0.5|3.6|0|330|1 bottle
Wine, red|wine|85|0.1|2.6|0|150|1 glass
Latte / coffee with milk|coffee|50|2.9|4.5|2.2|300|1 cup
Energy drink|energydrink|45|0|11|0|250|1 can
`;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const BUILTIN_FOODS = TABLE.trim().split('\n').map((line) => {
  const [name, cat, kcal, p, c, f, g, label] = line.split('|');
  return {
    id: 'b_' + slug(name), name, cat, src: 'builtin',
    per100: { kcal: +kcal, p: +p, c: +c, f: +f },
    serving: { g: +g, label },
  };
});
