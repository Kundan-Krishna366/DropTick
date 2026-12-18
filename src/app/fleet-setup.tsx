import { Package, Warehouse, Plus, Users } from "lucide-react";
import { formGrid } from "./dashboard-ui";
import { form, type Operate } from "./dashboard";
export default function FleetSetup({
  fleet,
  admin,
  operate,
}: {
  fleet: string;
  admin: boolean;
  operate: Operate;
}) {
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <article className="col-span-full flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3>
            <Warehouse />
            Manual fleet setup
          </h3>
          <p>
            {fleet
              ? "Register couriers and place orders for the selected fleet."
              : "Select a fleet above to register riders and place orders."}
          </p>
        </div>
        {admin && (
          <form
            className="flex flex-wrap gap-2 [&_input]:min-w-36 [&_input]:flex-1"
            onSubmit={(e) => void operate("fleets", "POST", form(e))}
          >
            <input aria-label="Fleet name" name="name" required placeholder="Fleet name" />
            <button>
              <Plus size={16} />
              Create fleet
            </button>
          </form>
        )}
      </article>
      {fleet && (
        <>
          <article>
            <h3>
              <Users />
              Register a courier
            </h3>
            <p>Enter the rider’s starting location.</p>
            <form
              className={formGrid}
              onSubmit={(e) => {
                const values = form(e);
                void operate("agents", "POST", {
                  fleetId: fleet,
                  name: values.name,
                  email: values.email,
                  currentLatitude: Number(values.lat),
                  currentLongitude: Number(values.lon),
                });
              }}
            >
              <label>
                Name
                <input required name="name" placeholder="Agent name" />
              </label>
              <label>
                Email
                <input required type="email" name="email" placeholder="Agent email" />
              </label>
              <Coordinates />
              <button>Register agent</button>
            </form>
          </article>
          <article>
            <h3>
              <Package />
              New delivery
            </h3>
            <p>Choose an address within 2 km of a local warehouse.</p>
            <form
              className={formGrid}
              onSubmit={(e) => {
                const values = form(e);
                void operate("requests", "POST", {
                  fleetId: fleet,
                  deliveryAddress: values.address,
                  customerLatitude: Number(values.lat),
                  customerLongitude: Number(values.lon),
                });
              }}
            >
              <label className="col-span-full">
                Delivery address
                <input required name="address" maxLength={240} placeholder="House, street and sector" />
              </label>
              <label>
                Customer latitude
                <input name="lat" required type="number" step="any" min="-90" max="90" />
              </label>
              <label>
                Customer longitude
                <input name="lon" required type="number" step="any" min="-180" max="180" />
              </label>
              <button>Place delivery order</button>
            </form>
          </article>
        </>
      )}
    </div>
  );
}
function Coordinates() {
  return (
    <>
      <label>
        Latitude
        <input required name="lat" type="number" step="any" min="-90" max="90" placeholder="Latitude" />
      </label>
      <label>
        Longitude
        <input
          required
          name="lon"
          type="number"
          step="any"
          min="-180"
          max="180"
          placeholder="Longitude"
        />
      </label>
    </>
  );
}
