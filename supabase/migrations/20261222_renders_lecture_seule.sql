-- À appliquer APRÈS la mise en ligne du site qui utilise start_render / cancel_render :
-- les rendus ne se créent et ne se modifient plus directement depuis un compte.
revoke insert, update, delete, truncate on public.renders from anon, authenticated;
