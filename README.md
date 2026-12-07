# EcoPark — Smart Parking & Emissions Study

A browser-based smart parking prototype for the research project. It simulates a 24-space parking lot and records vehicle arrivals, nearest suitable slot allocation, exits, search-distance estimates, fuel use, and estimated CO₂ impact.

## Run it

Open `index.html` in a modern browser. No package installation or server is needed. The app stores its records in that browser's local storage; data remains on the device and is not synchronized to other browsers.

## Use the app

- **Live parking:** View available, occupied, and recommended spaces. Select an occupied slot to register that vehicle's exit.
- **Register vehicle:** Enter a registration, vehicle type, fuel type, and mileage. EcoPark assigns the nearest open slot of the matching type.
- **Impact analytics:** See estimated search distance, fuel, and CO₂ comparisons. Export the record-level data or summary as CSV.
- **Experiment lab:** Run a repeatable illustrative comparison for 10–200 arrivals at 25%, 50%, 75%, or 90% occupancy.
- **Vehicle records:** Search and filter the history, register exits, and export the full history.

The first launch loads four fictional vehicles that are already parked, with no previous exit history. New registrations and exits are saved locally. Clearing the browser's site data removes the saved records and restores this fresh sample dataset.

## Calculation assumptions

- Smart search distance uses each assigned space's modeled distance from the entrance.
- Traditional search distance is a simulated comparison estimate based on lot crowding. It is not a measured baseline.
- Fuel consumed = search distance (km) ÷ entered vehicle mileage (km/L).
- Estimated CO₂ = fuel consumed (L) × emission factor: petrol 2.31 kg/L; diesel 2.68 kg/L.
- The experiment lab uses an illustrative petrol mileage assumption of 15 km/L and modeled distances that increase with occupancy.

These values are estimates for demonstrating a research method, not direct exhaust measurements. Replace the assumptions with documented, collected data for a final study.
