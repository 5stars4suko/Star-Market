import Stripe from 'stripe';
import {config,validPublicUrl} from './config.js';
export class Commerce {
  constructor(store){this.store=store;this.stripe=config.stripeKey&&config.webhookSecret&&validPublicUrl()?new Stripe(config.stripeKey):null;this.onChange=async()=>{};}
  async checkout(user,kind,item,code){
    if(!this.stripe)throw Error('Online checkout is not configured. Open a purchase-help ticket.');
    const o=this.store.order(user,kind,item,code);
    const s=await this.stripe.checkout.sessions.create({mode:'payment',line_items:[{price_data:{currency:'usd',unit_amount:o.amount,product_data:{name:o.name}},quantity:1}],client_reference_id:o.id,metadata:{order_id:o.id},success_url:config.publicUrl+'/purchase/success',cancel_url:config.publicUrl+'/purchase/cancel'},{idempotencyKey:o.id});
    this.store.run('UPDATE orders SET session=? WHERE id=?',s.id,o.id);
    if(!s.url)throw Error('Checkout unavailable.');return s.url;
  }
  async handle(raw,signature){
    if(!this.stripe)throw Error('Stripe is not configured.');
    const e=this.stripe.webhooks.constructEvent(raw,signature,config.webhookSecret);
    if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(e.type)){
      const s=e.data.object;if(s.payment_status==='paid'&&s.mode==='payment'&&s.metadata?.order_id){
        const r=this.store.fulfill(s.metadata.order_id,s.id,typeof s.payment_intent==='string'?s.payment_intent:s.payment_intent?.id,s.amount_total,s.currency);
        if(r.changed)await this.onChange(r.user,true).catch(console.error);
      }
    }else if(e.type==='charge.refunded'){
      const c=e.data.object;if(c.refunded&&c.payment_intent){const u=this.store.refund(typeof c.payment_intent==='string'?c.payment_intent:c.payment_intent.id);if(u)await this.onChange(u,false).catch(console.error);}
    }
  }
}
