// The stylesheets of StatisticsScreen.jsx and of everything it imports, in their order (#212). The screen is
// loaded on demand, but its styles stay in the start file at the place they always had: loaded later,
// they would stand after type-scale.css and control-sizes.css and win over them.
// tests/on-demand-sections.mjs compares this list with the imports and prints the list to write.
import '../statistics-insights.css';
import '../statistics-interactive-chart.css';
import '../section-placeholder.css';
import '../statistics.css';
import '../statistics-hub.css';
import '../statistics-hub-v2.css';
import '../statistics-cloud-sync.css';
import '../statistics-photo-uploader.css';
