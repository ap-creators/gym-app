// The stylesheets of NutritionScreen.jsx and of everything it imports, in their order (#212). The screen is
// loaded on demand, but its styles stay in the start file at the place they always had: loaded later,
// they would stand after type-scale.css and control-sizes.css and win over them.
// tests/on-demand-sections.mjs compares this list with the imports and prints the list to write.
import '../nutrition-screen.css';
import '../meal-plans.css';
